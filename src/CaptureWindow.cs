using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

class CaptureWindow {
    [StructLayout(LayoutKind.Sequential)]
    struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr window, IntPtr dc, uint flags);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    static int Main(string[] args) {
        try {
            SetProcessDPIAware();
            using (var process = Process.GetProcessById(int.Parse(args[0])))
            using (var output = new BinaryWriter(Console.OpenStandardOutput()))
            using (var quality = new EncoderParameters(1))
            using (var bytes = new MemoryStream()) {
                var window = process.MainWindowHandle;
                Rect rect;
                if (window == IntPtr.Zero || !GetWindowRect(window, out rect))
                    throw new Exception("Browser window is unavailable");
                var jpeg = ImageCodecInfo.GetImageEncoders().Single(x => x.MimeType == "image/jpeg");
                quality.Param[0] = new EncoderParameter(Encoder.Quality, 94L);
                using (var image = new Bitmap(rect.Right-rect.Left, rect.Bottom-rect.Top, PixelFormat.Format24bppRgb))
                using (var g = Graphics.FromImage(image)) {
                    while (!process.HasExited) {
                        var clock = Stopwatch.StartNew();
                        int owner;
                        GetWindowThreadProcessId(window, out owner);
                        if (owner != process.Id || IsIconic(window) || !GetWindowRect(window, out rect)
                            || rect.Right-rect.Left != image.Width || rect.Bottom-rect.Top != image.Height)
                            throw new Exception("Keep the original browser window open at its initial size");
                        var dc = g.GetHdc();
                        try {
                            // PW_RENDERFULLCONTENT includes composited Chrome content.
                            if (!PrintWindow(window, dc, 2)) throw new Exception("PrintWindow failed");
                        } finally { g.ReleaseHdc(dc); }
                        bool visible = false;
                        for (int y = 12; y < image.Height && !visible; y += 32)
                            for (int x = 12; x < image.Width; x += 32)
                                if (image.GetPixel(x, y).GetBrightness() > 0.12f) { visible = true; break; }
                        if (!visible) throw new Exception("Browser window returned a blank frame");
                        bytes.SetLength(0);
                        image.Save(bytes, jpeg, quality);
                        output.Write((int)bytes.Length);
                        output.Write(bytes.GetBuffer(), 0, (int)bytes.Length);
                        output.Flush();
                        Thread.Sleep(Math.Max(0, 33 - (int)clock.ElapsedMilliseconds));
                    }
                }
            }
            return 0;
        } catch (Exception e) {
            Console.Error.WriteLine(e.Message);
            return 1;
        }
    }
}
