$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
try {
    $request = [Console]::In.ReadToEnd() | ConvertFrom-Json
    $excel = [Runtime.InteropServices.Marshal]::GetActiveObject('Excel.Application')
    $book = $excel.ActiveWorkbook
    if (!$book -or !$excel.Visible) { throw 'unavailable' }
    $identity = [string]$excel.Hwnd + ':' + [string]$book.FullName
    $sheet = $book.ActiveSheet
    $result = @{status='ok';origin='excel';name=[string]$book.Name;identity=$identity;sheet=[string]$sheet.Name}
    switch ($request.action) {
        'list_sheets' { $result.sheets = @($book.Worksheets | ForEach-Object { @{name=[string]$_.Name;index=[int]$_.Index} }) }
        'switch_sheet' {
            if ($request.index) { $sheet = $book.Worksheets.Item([int]$request.index) }
            else { $sheet = $book.Worksheets.Item([string]$request.name) }
            $sheet.Activate()
            $result.sheet = [string]$sheet.Name
        }
        'read_range' {
            if ([string]$request.range -notmatch '^[A-Za-z]{1,3}[1-9][0-9]{0,6}(:[A-Za-z]{1,3}[1-9][0-9]{0,6})?$') { throw 'range' }
            $range = $sheet.Range([string]$request.range)
            if ($range.CountLarge -gt 1000) { throw 'range' }
            $result.cells = @($range.Cells | ForEach-Object { @{address=$_.Address($false,$false);value=$_.Value2;formula=$_.Formula} })
        }
        'write_cells' {
            if (!$request.confirmed -or $request.identity -cne $identity -or $request.sheet -cne [string]$sheet.Name) { throw 'changed' }
            if (!$request.cells -or $request.cells.Count -gt 100) { throw 'cells' }
            foreach ($cell in $request.cells) {
                if ([string]$cell.address -notmatch '^[A-Za-z]{1,3}[1-9][0-9]{0,6}$') { throw 'range' }
                $null = $sheet.Range([string]$cell.address)
            }
            foreach ($cell in $request.cells) {
                $target = $sheet.Range([string]$cell.address)
                if ($null -ne $cell.formula) { $target.Formula = [string]$cell.formula }
                elseif ($cell.value -is [string]) { $target.Value2 = "'" + $cell.value }
                else { $target.Value2 = $cell.value }
            }
            $result.written = $request.cells.Count
        }
        default { throw 'action' }
    }
    [Console]::Write(($result | ConvertTo-Json -Depth 8 -Compress))
} catch { [Console]::Write('{"status":"error"}') }
