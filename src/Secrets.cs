// The Windows store for ItsaDemo secrets: Credential Manager. macOS uses
// Keychain and Linux the Secret Service; see secrets.js.
//   Secrets.exe get <target>      print the saved value (exit 3: none)
//   Secrets.exe set <target>      save the value read from standard input
//   Secrets.exe delete <target>   forget it (exit 3: none)
//   Secrets.exe list <prefix>     print saved target names, never values
// C# 5 for the csc.exe that ships with Windows.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

static class Secrets {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct Credential {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public int CredentialBlobSize; public IntPtr CredentialBlob; public int Persist;
    public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
  }
  const int Generic = 1, LocalMachine = 2;
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredWrite(ref Credential c, int flags);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredRead(string target, int type, int flags, out IntPtr c);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredDelete(string target, int type, int flags);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredEnumerate(string filter, int flags, out int count, out IntPtr list);
  [DllImport("advapi32.dll")] static extern void CredFree(IntPtr p);

  static string Read(string target) {
    IntPtr p;
    if (!CredRead(target, Generic, 0, out p)) return null;
    try {
      Credential c = (Credential)Marshal.PtrToStructure(p, typeof(Credential));
      byte[] blob = new byte[c.CredentialBlobSize];
      Marshal.Copy(c.CredentialBlob, blob, 0, blob.Length);
      return Encoding.Unicode.GetString(blob);
    } finally { CredFree(p); }
  }

  static void Write(string target, string value) {
    byte[] blob = Encoding.Unicode.GetBytes(value);
    Credential c = new Credential();
    c.Type = Generic; c.TargetName = target; c.Persist = LocalMachine; c.UserName = "ItsaDemo";
    c.Comment = target.StartsWith("ItsaDemoDevice:", StringComparison.Ordinal)
      ? "ItsaDemo device pairing. Remove with itsademo device unpair."
      : "Saved by ItsaDemo. Remove it with: itsademo secret forget";
    c.CredentialBlobSize = blob.Length;
    c.CredentialBlob = Marshal.AllocHGlobal(blob.Length);
    try {
      Marshal.Copy(blob, 0, c.CredentialBlob, blob.Length);
      if (!CredWrite(ref c, 0)) throw new Exception("Windows could not save the password (error " + Marshal.GetLastWin32Error() + ").");
    } finally { Marshal.FreeHGlobal(c.CredentialBlob); }
  }

  static int Main(string[] args) {
    Console.OutputEncoding = new UTF8Encoding(false);
    try {
      if (args.Length == 2 && args[0] == "get") {
        string v = Read(args[1]);
        if (v == null) return 3;
        Console.Out.Write(v); return 0;
      }
      if (args.Length == 2 && args[0] == "set") {
        string v = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)).ReadToEnd();
        if (v.Length == 0) return 2;
        Write(args[1], v); return 0;
      }
      if (args.Length == 2 && args[0] == "delete") return CredDelete(args[1], Generic, 0) ? 0 : 3;
      if (args.Length == 2 && args[0] == "list") {
        int count; IntPtr list;
        if (!CredEnumerate(args[1] + "*", 0, out count, out list)) return 0;
        try {
          for (int i = 0; i < count; i++) {
            Credential c = (Credential)Marshal.PtrToStructure(Marshal.ReadIntPtr(list, i * IntPtr.Size), typeof(Credential));
            Console.Out.WriteLine(c.TargetName);
          }
        } finally { CredFree(list); }
        return 0;
      }
      Console.Error.WriteLine("Usage: Secrets get|set|delete|list");
      return 2;
    } catch (Exception e) {
      Console.Error.WriteLine(e.Message);
      return 1;
    }
  }
}
