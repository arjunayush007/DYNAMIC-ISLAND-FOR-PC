Set fso = CreateObject("Scripting.FileSystemObject")
Set WshShell = CreateObject("WScript.Shell")
baseDir = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = baseDir
WshShell.Run """" & baseDir & "\node_modules\electron\dist\electron.exe"" .", 0, False
