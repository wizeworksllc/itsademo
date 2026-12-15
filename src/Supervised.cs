using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// This controller only receives a process ID for a newly launched dedicated
// Chrome. It never reads browser data or uses desktop-wide capture.
class Supervised : Form {
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rect rect);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    delegate bool FindWindow(IntPtr h, IntPtr state);
    [DllImport("user32.dll")] static extern bool EnumWindows(FindWindow callback, IntPtr state);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, System.Text.StringBuilder value, int capacity);
    readonly Process chrome;
    readonly BinaryWriter pipe = new BinaryWriter(Console.OpenStandardOutput());
    readonly ImageCodecInfo jpeg = ImageCodecInfo.GetImageEncoders().Single(x=>x.MimeType=="image/jpeg");
    readonly Timer poll = new Timer { Interval=40 };
    readonly Button toggle = new Button { Text="Record", Width=108, Height=36, Left=12, Top=72 };
    readonly Button save = new Button { Text="Save", Width=80, Height=36, Left=128, Top=72, Enabled=false };
    readonly Button discard = new Button { Text="Discard", Width=80, Height=36, Left=216, Top=72 };
    readonly Label status = new Label { Left=14, Top=9, Width=290, Height=25 };
    readonly Label hint = new Label { Left=14, Top=36, Width=290, Height=32 };
    readonly Stopwatch duration = new Stopwatch();
    bool recording, saved;
    IntPtr target;
    bool startedInChrome;
    protected override bool ShowWithoutActivation { get { return true; } }

    bool Ours(IntPtr h) {
        int pid;
        GetWindowThreadProcessId(h,out pid);
        if (pid!=chrome.Id || chrome.HasExited || IsIconic(h) || !IsWindowVisible(h)) return false;
        var kind = new System.Text.StringBuilder(128);
        GetClassName(h,kind,128);
        return kind.ToString()=="Chrome_WidgetWin_1";
    }
    // Tooltips and account bubbles share the normal Chrome window class.
    // Check the bounds before selecting a target, not after switching to it.
    bool CaptureWindow(IntPtr h) {
        Rect r;
        if(!Ours(h) || !GetWindowRect(h,out r)) return false;
        int w=r.Right-r.Left,hgt=r.Bottom-r.Top;
        return w>=320 && w<=8192 && hgt>=220 && hgt<=8192;
    }
    IntPtr BrowserWindow() {
        var active=GetForegroundWindow();
        if(CaptureWindow(active)) return active;
        if(CaptureWindow(target)) return target;
        IntPtr result=IntPtr.Zero;
        EnumWindows(delegate(IntPtr h, IntPtr state) {
            if(!CaptureWindow(h)) return true;
            result=h;
            return false;
        },IntPtr.Zero);
        return result;
    }
    void Signal(int n) { pipe.Write(n); pipe.Flush(); }
    void Pause(string why, bool interrupted=false) {
        if(recording) {
            recording=false; duration.Stop(); Signal(0);
            Console.Error.WriteLine("Capture paused at "+duration.Elapsed.ToString(@"mm\:ss")+". "+why);
        }
        status.Text="PAUSED   /   "+duration.Elapsed.ToString(@"mm\:ss")+" recorded";
        BackColor=interrupted ? Color.FromArgb(255,226,163) : Color.White;
        status.ForeColor=interrupted ? Color.FromArgb(116,49,0) : Color.FromArgb(20,88,68);
        hint.Text=why; toggle.Text="Record";
    }
    void Frame() {
        Rect r;
        if(!Ours(target) || !GetWindowRect(target,out r)) { Pause("Focus Chrome, then click Record to continue.",true); return; }
        int w=r.Right-r.Left,h=r.Bottom-r.Top;
        if(w<320 || h<220 || w>8192 || h>8192) { Pause("Restore Chrome, then click Record to continue.",true); return; }
        using(var bmp=new Bitmap(w,h,PixelFormat.Format24bppRgb))
        using(var g=Graphics.FromImage(bmp))
        using(var mem=new MemoryStream())
        using(var options=new EncoderParameters(1)) {
            var dc=g.GetHdc();
            bool ok;
            try { ok=PrintWindow(target,dc,2); } finally { g.ReleaseHdc(dc); }
            if(!ok || !Ours(target)) { Pause("Chrome changed. Refocus it and click Record.",true); return; }
            // Retain the site at normal Chrome scale. Hide long URL tails and
            // tab captions before writing even a temporary frame.
            using(var dark=new SolidBrush(Color.FromArgb(33,34,38))) {
                g.FillRectangle(dark,0,0,w,41);
                g.FillRectangle(dark,Math.Min(300,w),40,Math.Max(0,w-300),48);
            }
            var pos=Cursor.Position;
            if(GetForegroundWindow()==target) Cursors.Arrow.Draw(g,new Rectangle(pos.X-r.Left,pos.Y-r.Top,24,24));
            options.Param[0]=new EncoderParameter(Encoder.Quality,94L);
            using(var canvas=new Bitmap(1920,1080,PixelFormat.Format24bppRgb))
            using(var output=Graphics.FromImage(canvas)) {
                output.Clear(Color.FromArgb(26,28,34));
                double scale=Math.Min(1920.0/w,1080.0/h);
                int sw=(int)Math.Round(w*scale), sh=(int)Math.Round(h*scale);
                output.DrawImage(bmp,(1920-sw)/2,(1080-sh)/2,sw,sh);
                canvas.Save(mem,jpeg,options);
            }
            pipe.Write((int)mem.Length);pipe.Write(mem.GetBuffer(),0,(int)mem.Length);pipe.Flush();
            save.Enabled=true;
        }
    }
    void Tick(object sender,EventArgs args) {
        if(chrome.HasExited) {
            Pause(save.Enabled?"Chrome closed. Save or discard your take.":"Close the other dedicated Chrome window and retry.");
            poll.Stop();toggle.Enabled=false;
            if(!save.Enabled) Close();
            return;
        }
        IntPtr active=GetForegroundWindow();
        if(!recording) return;
        if(Ours(active)) startedInChrome=true;
        else if(startedInChrome && active!=Handle && active!=IntPtr.Zero) {
            Pause("Chrome lost focus. Return to a safe screen and click Record to resume.",true);return;
        }
        target=BrowserWindow();
        if(duration.Elapsed.TotalMinutes>=10) {
            Pause("Time limit reached. Save or discard this take.",true);toggle.Enabled=false;return;
        }
        status.Text="RECORDING   /   "+duration.Elapsed.ToString(@"mm\:ss");
        Frame();
    }
    Supervised(Process browser) {
        chrome=browser;
        Text="ItsaDemo!  |  Supervised capture";
        TopMost=true; FormBorderStyle=FormBorderStyle.FixedToolWindow;
        StartPosition=FormStartPosition.Manual;
        var area=Screen.PrimaryScreen.WorkingArea;
        Location=new Point(area.Left+12,area.Bottom-175);
        ClientSize=new Size(310,120); BackColor=Color.White;
        Font=new Font("Segoe UI",9);status.Font=new Font("Segoe UI",11,FontStyle.Bold);
        Controls.AddRange(new Control[]{toggle,save,discard,status,hint});
        Pause("Sign in privately. Record only safe screens.");
        toggle.Click+=delegate {
            if(recording) { Pause("Capture stopped. You can resume or save.");return; }
            target=IntPtr.Zero;
            target=BrowserWindow();
            startedInChrome=false;
            if(!Ours(target)) {Console.Error.WriteLine("Waiting for Chrome focus.");Pause("Click inside the dedicated Chrome window, then click Record.");return;}
            recording=true;duration.Start();toggle.Text="Pause";
            BackColor=Color.FromArgb(255,241,242);
            status.ForeColor=Color.Firebrick;hint.Text="Pause before entering any private information.";
            Console.Error.WriteLine("Recording started.");Tick(null,null);
        };
        save.Click+=delegate {
            Pause("Capture off. Record again to continue this take.");
            if(duration.Elapsed.TotalSeconds<4 && MessageBox.Show(this,
                "Only "+duration.Elapsed.TotalSeconds.ToString("0.0")+" seconds recorded. Save this short take?\n\nChoose No to keep the clip and record more.",
                "ItsaDemo!  |  Short take",MessageBoxButtons.YesNo,MessageBoxIcon.Information,
                MessageBoxDefaultButton.Button2)!=DialogResult.Yes) return;
            Signal(-1);saved=true;Close();
        };
        discard.Click+=delegate {Close();};
        FormClosing+=delegate(object s,FormClosingEventArgs ev) {
            poll.Stop();
            if(!saved && save.Enabled) {
                Pause("Recording paused.");
                if(MessageBox.Show(this,"Discard the entire take?","ItsaDemo!",MessageBoxButtons.YesNo)!=DialogResult.Yes) {
                    ev.Cancel=true;poll.Start();
                }
            }
        };
        poll.Tick+=Tick;poll.Start();
    }
    [STAThread] static int Main(string[] args) {
        SetProcessDPIAware(); Application.EnableVisualStyles();
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
        try {
            using(var p=Process.GetProcessById(int.Parse(args[0])))
            using(var app=new Supervised(p)) Application.Run(app);
            return 0;
        } catch(Exception e) {Console.Error.WriteLine(e.Message);return 1;}
    }
}
