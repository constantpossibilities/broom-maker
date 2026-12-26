// Broom Maker as a Windows app: starts the tool (serve.js) without a console, shows its page in a window of its own, and stops it when the window closes.
// Built by build.cmd with the compiler that comes with Windows, so only C# 5 here. The window's inside is Microsoft's WebView2, which Windows 11 has built in.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

[assembly: AssemblyTitle("Broom Maker")]
[assembly: AssemblyProduct("Broom Maker")]
[assembly: AssemblyDescription("Broom Maker")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Start
{
    public static readonly string Home = AppDomain.CurrentDomain.BaseDirectory;
    public static readonly string Own = Path.Combine(Home, "work", "app");      // the window's own files; never uploaded

    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr w, int how);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr w);

    [STAThread]
    static void Main()
    {
        AppDomain.CurrentDomain.AssemblyResolve += delegate(object s, ResolveEventArgs a) { return a.Name.StartsWith("Microsoft.Web.WebView2.Core,") ? Assembly.Load(Inside("core")) : null; };
        bool first;
        using (new Mutex(true, "BroomMaker " + Home.ToLowerInvariant().Replace('\\', '/'), out first))
        {
            if (!first) { Front(); return; }                                    // it is open already
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Run();
        }
    }
    static void Run() { Application.Run(new Window()); }                        // apart from Main, so the part above is in place before WebView2 is looked for

    public static byte[] Inside(string name)
    {
        using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name)) { var b = new byte[s.Length]; for (int n = 0; n < b.Length;) n += s.Read(b, n, b.Length - n); return b; }
    }
    static void Front()
    {
        foreach (var p in Process.GetProcessesByName(Process.GetCurrentProcess().ProcessName))
            if (p.Id != Process.GetCurrentProcess().Id && p.MainWindowHandle != IntPtr.Zero) { if (IsIconic(p.MainWindowHandle)) ShowWindow(p.MainWindowHandle, 9); SetForegroundWindow(p.MainWindowHandle); }
    }
}

class Window : Form
{
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr w, int what, ref int value, int size);
    static readonly Color Night = Color.FromArgb(7, 12, 20);
    readonly StringBuilder errors = new StringBuilder();
    readonly string placeFile = Path.Combine(Start.Own, "window.txt");
    readonly Label text = new Label();
    Process tool;
    CoreWebView2Controller view;
    Rectangle before;                                                           // where the window was before full screen
    bool full, closing;

    public Window()
    {
        Text = "Broom Maker";
        Icon = new Icon(new MemoryStream(Start.Inside("icon")));
        BackColor = Night;
        AutoScaleMode = AutoScaleMode.Dpi;
        MinimumSize = new Size(560, 480);
        text.Dock = DockStyle.Fill;
        text.TextAlign = ContentAlignment.MiddleCenter;
        text.ForeColor = Color.FromArgb(163, 177, 194);
        text.Font = new Font("Bahnschrift", 20);
        text.Text = "Broom Maker";
        Controls.Add(text);
        Place();
        Directory.CreateDirectory(Start.Own);
    }

    void Place()                                                                // where it was last time, if that is still on a screen
    {
        var screen = Screen.PrimaryScreen.WorkingArea;
        var size = new Size(Math.Min(1600, screen.Width * 88 / 100), Math.Min(980, screen.Height * 88 / 100));
        StartPosition = FormStartPosition.Manual;
        Bounds = new Rectangle(screen.X + (screen.Width - size.Width) / 2, screen.Y + (screen.Height - size.Height) / 2, size.Width, size.Height);
        try
        {
            var n = Array.ConvertAll(File.ReadAllText(placeFile).Split(' '), int.Parse);
            var kept = new Rectangle(n[0], n[1], n[2], n[3]);
            foreach (var s in Screen.AllScreens) if (s.WorkingArea.Contains(new Point(kept.X + kept.Width / 2, kept.Y + 20))) { Bounds = kept; break; }
            if (n[4] == 1) WindowState = FormWindowState.Maximized;
        }
        catch (Exception) { }                                                   // the first time
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        int dark = 1, colour = 0x140C07;                                        // the title bar in the colour of the page (blue, green, red)
        DwmSetWindowAttribute(Handle, 20, ref dark, 4);
        DwmSetWindowAttribute(Handle, 35, ref colour, 4);
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try
        {
            var ready = Tool();
            var inside = Page();
            var address = await ready;
            if (address == null || closing) return;
            if (!await inside) { Browser(address); return; }
            view.CoreWebView2.Navigate(address);
        }
        catch (Exception x) { Say(x.Message); }
    }

    // ---- the tool
    static string Node()
    {
        foreach (var dir in (Environment.GetEnvironmentVariable("PATH") + ";" + Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles) + "\\nodejs").Split(';'))
            try { var f = Path.Combine(dir.Trim().Trim('"'), "node.exe"); if (dir.Trim() != "" && File.Exists(f)) return f; } catch (ArgumentException) { }
        return null;
    }
    async Task<string> Tool()
    {
        var node = Node();
        if (node == null)
        {
            if (MessageBox.Show(this, "Broom Maker needs Node.js, which is free. Install it, then start Broom Maker again.\n\nOpen nodejs.org now?", Text, MessageBoxButtons.YesNo) == DialogResult.Yes) Process.Start("https://nodejs.org");
            Close();
            return null;
        }
        if (!File.Exists(Path.Combine(Start.Home, "serve.js"))) { Say("Broom Maker.exe has to stay in its folder.\nUnpack the whole zip first, then start it there."); return null; }
        tool = new Process();
        tool.StartInfo = new ProcessStartInfo(node, "serve.js --app") { WorkingDirectory = Start.Home, UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8 };
        tool.EnableRaisingEvents = true;
        var found = new TaskCompletionSource<string>();
        tool.OutputDataReceived += delegate(object s, DataReceivedEventArgs a) { var m = Regex.Match(a.Data ?? "", @"http://localhost:\d+"); if (m.Success) found.TrySetResult(m.Value); };
        tool.ErrorDataReceived += delegate(object s, DataReceivedEventArgs a) { if (a.Data != null) lock (errors) if (errors.Length < 4000) errors.AppendLine(a.Data); };
        tool.Exited += delegate { found.TrySetResult(null); if (!closing) try { BeginInvoke((Action)Stopped); } catch (InvalidOperationException) { } };
        tool.Start();
        tool.BeginOutputReadLine();
        tool.BeginErrorReadLine();
        return await found.Task;
    }
    void Stopped()
    {
        if (closing) return;
        string why;
        lock (errors) why = errors.ToString().Trim();
        Say("The tool stopped. Close this window and start it again." + (why == "" ? "" : "\n\n" + why));
    }
    void Say(string what)
    {
        if (view != null) view.IsVisible = false;
        text.Font = new Font("Segoe UI", 12);
        text.Text = what;
    }

    // ---- the page
    async Task<bool> Page()
    {
        try
        {
            var loader = Path.Combine(Start.Own, "WebView2Loader.dll");
            var bytes = Start.Inside("loader");
            if (!File.Exists(loader) || new FileInfo(loader).Length != bytes.Length) File.WriteAllBytes(loader, bytes);
            CoreWebView2Environment.SetLoaderDllFolderPath(Start.Own);
            var world = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Start.Own, "window"), null);
            if (closing) return true;
            view = await world.CreateCoreWebView2ControllerAsync(Handle);
        }
        catch (WebView2RuntimeNotFoundException) { return false; }
        view.DefaultBackgroundColor = Night;
        view.IsVisible = false;
        view.Bounds = ClientRectangle;
        var page = view.CoreWebView2;
        page.Settings.IsStatusBarEnabled = false;
        page.Settings.AreDevToolsEnabled = false;
        page.Settings.AreDefaultContextMenusEnabled = false;
        page.Settings.AreDefaultScriptDialogsEnabled = false;                   // or its messages would begin with "localhost says"
        page.ScriptDialogOpening += delegate(object s, CoreWebView2ScriptDialogOpeningEventArgs a) { var wait = a.GetDeferral(); var what = a.Message; BeginInvoke((Action)delegate { MessageBox.Show(this, what, Text); wait.Complete(); }); };
        page.NavigationCompleted += delegate { text.Visible = false; view.IsVisible = true; view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); };
        view.AcceleratorKeyPressed += delegate(object s, CoreWebView2AcceleratorKeyPressedEventArgs a) { if (a.VirtualKey == 0x7A && a.KeyEventKind == CoreWebView2KeyEventKind.KeyDown) { a.Handled = true; if (a.PhysicalKeyStatus.WasKeyDown == 0) BeginInvoke((Action)Full); } };   // F11
        return true;
    }
    void Browser(string address)                                                // no WebView2 on this computer
    {
        Process.Start(address);
        Say("Broom Maker is open in your browser.\nLeave this window open while you use it.");
    }
    void Full()
    {
        full = !full;
        if (full) { before = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; WindowState = FormWindowState.Normal; FormBorderStyle = FormBorderStyle.None; Bounds = Screen.FromControl(this).Bounds; }
        else { FormBorderStyle = FormBorderStyle.Sizable; Bounds = before; }
    }

    protected override void OnSizeChanged(EventArgs e) { base.OnSizeChanged(e); if (view != null && WindowState != FormWindowState.Minimized) view.Bounds = ClientRectangle; }
    protected override void OnMove(EventArgs e) { base.OnMove(e); if (view != null) view.NotifyParentWindowPositionChanged(); }
    protected override void OnActivated(EventArgs e) { base.OnActivated(e); if (view != null && view.IsVisible) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        closing = true;
        var b = full ? before : WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        try { File.WriteAllText(placeFile, string.Join(" ", new[] { b.X, b.Y, b.Width, b.Height, !full && WindowState == FormWindowState.Maximized ? 1 : 0 })); } catch (IOException) { }
        Hide();
        if (view != null) view.Close();
        if (tool != null) try { tool.StandardInput.Close(); if (!tool.WaitForExit(3000)) tool.Kill(); } catch (Exception) { }     // the tool ends when nobody talks to it any more, and takes its own Blender along
        base.OnFormClosing(e);
    }
}
