# Voices of Windows, without leaving this computer. Reads one request per line and answers with one
# line: both are JSON in base64, so accents never get lost on the way.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
[void][Windows.Media.SpeechSynthesis.SpeechSynthesisStream, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
[void][Windows.Media.Core.SpeechCue, Windows.Media.Core, ContentType = WindowsRuntime]

$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
$asTask = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$synth.Options.IncludeWordBoundaryMetadata = $true
try { $synth.Options.AppendedSilence = 'Min'; $synth.Options.PunctuationSilence = 'Default' } catch {}
$spanish = @([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.Language -like 'es*' })

function Send-Answer($answer) {
  $json = ConvertTo-Json $answer -Compress -Depth 4
  [Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)))
  [Console]::Out.Flush()
}

Send-Answer @{ voces = @($spanish | ForEach-Object { @{ nombre = $_.DisplayName; mujer = ($_.Gender -eq 'Female'); idioma = $_.Language } }) }

while ($null -ne ($line = [Console]::In.ReadLine())) {
  if (-not $line) { continue }
  try {
    $ask = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)) | ConvertFrom-Json
    $voice = $spanish | Where-Object { $_.DisplayName -eq $ask.voz } | Select-Object -First 1
    if ($voice) { $synth.Voice = $voice }
    $task = $asTask.Invoke($null, @($synth.SynthesizeSsmlToStreamAsync($ask.ssml)))
    $stream = $task.GetAwaiter().GetResult()
    $marks = New-Object System.Collections.ArrayList
    foreach ($track in $stream.TimedMetadataTracks) {
      foreach ($cue in $track.Cues) { [void]$marks.Add(@([int]$cue.StartPositionInInput, [Math]::Round($cue.StartTime.TotalSeconds, 3))) }
    }
    $reader = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
    $memory = New-Object IO.MemoryStream
    $reader.CopyTo($memory)
    $reader.Dispose()
    Send-Answer @{ marcas = $marks.ToArray(); wav = [Convert]::ToBase64String($memory.ToArray()) }
  } catch {
    Send-Answer @{ error = "$($_.Exception.Message)" }
  }
}
