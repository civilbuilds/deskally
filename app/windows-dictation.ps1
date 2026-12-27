$ErrorActionPreference = "Stop"
$stage = "engine"
$engine = $null
try {
    Add-Type -AssemblyName System.Speech
    $installed = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
    if (!$installed.Count) { throw "No recognizer" }
    $choice = $installed | Where-Object { $_.Culture.Name -eq [Globalization.CultureInfo]::CurrentUICulture.Name } | Select-Object -First 1
    if (!$choice) { $choice = $installed[0] }
    $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($choice)
    $stage = "grammar"
    $engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
    $stage = "microphone"
    $engine.SetInputToDefaultAudioDevice()
    $stage = "recognition"
    $result = $engine.Recognize([TimeSpan]::FromSeconds(9))
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    if ($result) { [Console]::Write($result.Text) }
} catch {
    $code = $_.Exception.GetBaseException().HResult.ToString("X8")
    [Console]::Error.WriteLine("DESKALLY $stage $code")
    exit 1
} finally {
    if ($engine) { $engine.Dispose() }
}
