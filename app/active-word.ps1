# Read the current Word or Excel buffer, including unsaved edits.
# No files are opened, saved or activated by this helper.
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
function Result($status) {
    [Console]::Write((@{status=$status} | ConvertTo-Json -Compress))
    exit 0
}
try {
    $word = $null
    $doc = $null
    $expected = [long]$env:DESKALLY_WINDOW
    if ($env:DESKALLY_KIND -ne "excel") {
        try { $word = [Runtime.InteropServices.Marshal]::GetActiveObject("Word.Application") } catch {}
    }
    if ($word -and $word.Visible -and $word.Documents.Count -gt 0) {
        $window = $word.ActiveWindow
        if (!$expected -or [long]$window.Hwnd -eq $expected) { $doc = $window.Document }
    }
    if (!$doc -and $env:DESKALLY_KIND -ne "excel") {
        # Word sometimes delays registering the active instance in the ROT.
        # Bind the Word editing pane directly, never a title or a file path.
        Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class WordPane {
  public delegate bool Visit(IntPtr h, IntPtr arg);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Visit visit, IntPtr arg);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,StringBuilder s,int n);
  [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr h,uint id,ref Guid iid,[MarshalAs(UnmanagedType.IDispatch)] out object obj);
  public static object Get(IntPtr parent) {
    object pane=null;
    EnumChildWindows(parent,delegate(IntPtr h,IntPtr arg) {
      var name=new StringBuilder(128);
      GetClassName(h,name,128);
      if (name.ToString()!="_WwG") return true;
      Guid iid=new Guid("00020400-0000-0000-C000-000000000046");
      return AccessibleObjectFromWindow(h,0xfffffff0,ref iid,out pane)!=0;
    },IntPtr.Zero);
    return pane;
  }
}
"@
        $handles = @(Get-Process WINWORD -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { $_.MainWindowHandle })
        if ($expected) { $handle = [IntPtr]$expected }
        elseif ($handles.Count -eq 1) { $handle = $handles[0] }
        else { Result "word_unavailable" }
        $pane = [WordPane]::Get($handle)
        if ($pane) { $doc = $pane.Document }
    }
    if (!$doc -and $env:DESKALLY_ACTION -like "word_*") { Result "word_unavailable" }
    if (!$doc) {
        try {
            $excel = [Runtime.InteropServices.Marshal]::GetActiveObject("Excel.Application")
            if ($excel -and $excel.Visible -and $excel.ActiveWorkbook) {
                $book = $excel.ActiveWorkbook
                $characters = 0
                $lines = New-Object 'System.Collections.Generic.List[string]'
                foreach ($sheet in $book.Worksheets) {
                    $lines.Add("Sheet: " + [string]$sheet.Name)
                    $range = $sheet.UsedRange
                    
                    foreach ($row in $range.Rows) {
                        if ($lines.Count -ge 30000) { $lines.Add("[Remaining rows omitted]"); break }
                        $cells = @($row.Cells | ForEach-Object { [string]$_.Text })
                        $line = $cells -join "`t"
                        $characters += $line.Length
                        if ($characters -gt 500000) { $lines.Add("[Remaining cells omitted]"); break }
                        $lines.Add($line)
                    }
                }
                $text = $lines -join "`n"

                [Console]::Write((@{status="ok";origin="excel";name=[string]$book.Name;text=$text} | ConvertTo-Json -Compress))
                exit 0
            }
        } catch {}
        Result "word_unavailable"
    }
    $identity = [string]$doc.Application.ActiveWindow.Hwnd + ':' + [string]$doc.FullName
    $selection = $doc.Application.Selection.Range
    if ($env:DESKALLY_ACTION -eq 'word_apply_edit') {
        $edit = [Console]::In.ReadToEnd() | ConvertFrom-Json
        if (!$edit.confirmed -or $edit.identity -cne $identity -or $edit.start -ne $selection.Start -or $edit.end -ne $selection.End -or $edit.selection -cne [string]$selection.Text) { throw 'changed' }
        $undo = $doc.Application.UndoRecord
        $undo.StartCustomRecord('DeskAlly edit')
        try { $selection.Text = [string]$edit.text }
        finally { $undo.EndCustomRecord() }
        [Console]::Write('{"status":"ok","edited":true}')
        exit 0
    }
    $body = $doc.Content

    $name = [string]$doc.Name
    $text = [string]$body.Text
    if ($text.Length -gt 500000) { $text = $text.Substring(0,500000) + "`n[Remaining text omitted]" }
    [Console]::Write((@{status="ok";origin="word";name=$name;text=$text;selection=[string]$selection.Text;start=$selection.Start;end=$selection.End;identity=$identity} | ConvertTo-Json -Compress))
} catch { Result "word_error" }
