using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace ADSolder;

// AD gives us the *document view* HWND. Only create a child of the dedicated
// tab. Never guess an active window, attach to a PCB or reparent an AD control.
internal sealed class AdDocument
{
    public nint Handle { get; }
    readonly uint owner;
    readonly nint container;

    public AdDocument(nint handle)
    {
        Handle = handle;
        container = GetParent(Handle);
        GetWindowThreadProcessId(Handle, out owner);
        if (!IsValid) throw new InvalidOperationException("未找到 AD-Solder.3D 文档，请在 AD 中重新运行 RunSolder。");
        using var process = Process.GetProcessById((int)owner);
        if (!process.ProcessName.Equals("X2", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("只能在 Altium Designer 的焊接文档内加载。");
    }

    public bool IsValid => Handle != 0 && container != 0 && owner != 0 &&
        GetWindowThreadProcessId(Handle, out var pid) != 0 && pid == owner &&
        GetParent(Handle) == container && WindowName(Handle, true) == "TTextWindow" &&
        WindowName(container, true) == "TViewComponent" && WindowName(container) == "AD-Solder.3D";

    static string WindowName(nint window, bool kind = false)
    {
        var name = new StringBuilder(128);
        if (kind) GetClassName(window, name, name.Capacity);
        else GetWindowText(window, name, name.Capacity);
        return name.ToString();
    }

    public int Run(string source, string? pcb, string? selection, bool smoke)
    {
        // On relaunch ask the old instance in this same tab to finish first.
        string id = $@"Local\ADSolder.{owner}.{Handle}";
        using var guard = new Mutex(false, id);
        using var reload = new EventWaitHandle(false, EventResetMode.AutoReset, id + ".reload");
        try
        {
            if (!guard.WaitOne(0))
            {
                if (smoke) throw new IOException("验收不替换正在使用的焊接标签。");
                reload.Set();
                if (!guard.WaitOne(5000)) throw new IOException("焊接助手仍在载入，请稍后重试。");
            }
        }
        catch (AbandonedMutexException) { /* The previous helper has already exited. */ }
        try
        {
            reload.Reset();
            if (!IsValid) return 1;
            using var child = new Workbench(source, smoke, this, pcb, selection);
            using var timer = new System.Windows.Forms.Timer { Interval = 100 };
            timer.Tick += (_, _) =>
            {
                if (reload.WaitOne(0) || !child.IsHandleCreated || !Layout(child))
                    child.Close();
            };
            if (!Layout(child)) throw new InvalidOperationException("无法创建 AD 文档子窗口。");
            child.Shown += (_, _) => Layout(child);
            timer.Start();
            Application.Run(child);
            return child.ExitStatus;
        }
        finally { guard.ReleaseMutex(); }
    }

    bool Layout(Workbench child)
    {
        if (!IsValid || GetParent(child.Handle) != Handle || !GetClientRect(Handle, out var rect))
            return false;
        if (rect.Right > 0 && rect.Bottom > 0 && child.Bounds != rect)
            child.Bounds = rect;
        child.SetDocumentVisible(IsWindowVisible(Handle));
        // WinForms creates non-top-level forms last in sibling order. Keep our
        // child above the placeholder, without bringing AD to the foreground.
        if (GetWindow(Handle, 5) != child.Handle)
            SetWindowPos(child.Handle, 0, 0, 0, 0, 0, 0x13); // NOSIZE | NOMOVE | NOACTIVATE
        return true;
    }

    [DllImport("user32.dll")] static extern nint GetParent(nint window);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(nint window);
    [DllImport("user32.dll")] static extern nint GetWindow(nint window, uint cmd);
    [DllImport("user32.dll")] static extern bool SetWindowPos(nint window, nint after, int x, int y, int w, int h, int flags);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(nint window, out uint pid);
    [DllImport("user32.dll")] static extern bool GetClientRect(nint window, out Rectangle rect);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetClassName(nint window, StringBuilder name, int length);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetWindowText(nint window, StringBuilder name, int length);
}
