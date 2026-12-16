using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// One top-level window as the controller sees it. Handle is the stable
// identity: Windows never reuses it while the window exists.
struct Candidate {
    public long Handle; public int Pid; public string Kind;
    public bool Visible, Minimized; public int Width, Height;
}

// The window choice, kept free of Windows calls so tests can drive it.
static class Choice {
    public static bool Eligible(Candidate c, int pid) {
        return c.Handle!=0 && c.Pid==pid && c.Visible && !c.Minimized && c.Kind=="Chrome_WidgetWin_1"
            && c.Width>=320 && c.Width<=8192 && c.Height>=220 && c.Height<=8192;
    }
    // 1. The focused window, so a consent popup the operator opens is followed.
    // 2. The current target, so a tooltip or a click elsewhere never moves it.
    // 3. The most recent earlier target that still exists.
    // 4. The largest eligible window; the lowest handle breaks a tie.
    public static long Pick(int pid, long active, long current, IList<long> history, IList<Candidate> all) {
        var by=new Dictionary<long,Candidate>();
        foreach(var c in all) if(Eligible(c,pid)) by[c.Handle]=c;
        if(by.ContainsKey(active)) return active;
        if(by.ContainsKey(current)) return current;
        for(int i=history.Count-1;i>=0;i--) if(by.ContainsKey(history[i])) return history[i];
        long best=0; long area=-1;
        foreach(var c in by.Values) {
            long a=(long)c.Width*c.Height;
            if(a>area || (a==area && c.Handle<best)) { best=c.Handle; area=a; }
        }
        return best;
    }
    // Test mode: read "pid", "active", "current", "history" and "window" lines.
    public static int Run(System.IO.TextReader input) {
        int pid=0; long active=0,current=0; var history=new List<long>(); var all=new List<Candidate>();
        string line;
        while((line=input.ReadLine())!=null) {
            var f=line.Trim().Split(new[]{' '},StringSplitOptions.RemoveEmptyEntries);
            if(f.Length==0) continue;
            switch(f[0]) {
                case "pid": pid=int.Parse(f[1]); break;
                case "active": active=long.Parse(f[1]); break;
                case "current": current=long.Parse(f[1]); break;
                case "history": for(int i=1;i<f.Length;i++) history.Add(long.Parse(f[i])); break;
                case "window": all.Add(new Candidate{Handle=long.Parse(f[1]),Pid=int.Parse(f[2]),Kind=f[3],
                    Visible=f[4]=="1",Minimized=f[5]=="1",Width=int.Parse(f[6]),Height=int.Parse(f[7])}); break;
                default: throw new Exception("Unknown line: "+f[0]);
            }
        }
        Console.Out.WriteLine(Pick(pid,active,current,history,all));
        Console.Out.Flush();
        return 0;
    }
}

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

    readonly List<long> history=new List<long>();
    Candidate Describe(IntPtr h) {
        var c=new Candidate{Handle=h.ToInt64()};
        if(h==IntPtr.Zero) return c;
        GetWindowThreadProcessId(h,out c.Pid);
        var kind=new System.Text.StringBuilder(128);
        GetClassName(h,kind,128);
        c.Kind=kind.ToString(); c.Visible=IsWindowVisible(h); c.Minimized=IsIconic(h);
        Rect r;
        if(GetWindowRect(h,out r)) { c.Width=r.Right-r.Left; c.Height=r.Bottom-r.Top; }
        return c;
    }
    bool Ours(IntPtr h) {
        if(chrome.HasExited || h==IntPtr.Zero) return false;
        var c=Describe(h);
        return c.Pid==chrome.Id && c.Visible && !c.Minimized && c.Kind=="Chrome_WidgetWin_1";
    }
    // Tooltips and account bubbles share the normal Chrome window class.
    // Choice checks the bounds before selecting a target, not after switching to it.
    IntPtr BrowserWindow() {
        if(chrome.HasExited) return IntPtr.Zero;
        var all=new List<Candidate>();
        EnumWindows(delegate(IntPtr h, IntPtr state) { all.Add(Describe(h)); return true; },IntPtr.Zero);
        var active=GetForegroundWindow();
        if(active!=IntPtr.Zero && !all.Exists(c=>c.Handle==active.ToInt64())) all.Add(Describe(active));
        return new IntPtr(Choice.Pick(chrome.Id,active.ToInt64(),target.ToInt64(),history,all));
    }
    void Use(IntPtr next) {
        if(next==target) return;
        if(target!=IntPtr.Zero) { history.Remove(target.ToInt64()); history.Add(target.ToInt64()); }
        target=next;
        Rect r;
        if(recording && next!=IntPtr.Zero && GetWindowRect(next,out r))
            Console.Error.WriteLine("Window changed: "+(r.Right-r.Left)+"x"+(r.Bottom-r.Top));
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
        Use(BrowserWindow());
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
            if(args.Length==1 && args[0]=="--choose") return Choice.Run(Console.In);
            using(var p=Process.GetProcessById(int.Parse(args[0])))
            using(var app=new Supervised(p)) Application.Run(app);
            return 0;
        } catch(Exception e) {Console.Error.WriteLine(e.Message);return 1;}
    }
}
