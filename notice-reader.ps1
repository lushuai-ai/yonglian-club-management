# Input and output are JSON on stdin/stdout. No uploaded names are used as paths.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.IO.Compression

function Read-Docx([byte[]]$bytes) {
  $zip = [IO.Compression.ZipArchive]::new([IO.MemoryStream]::new($bytes), [IO.Compression.ZipArchiveMode]::Read)
  try {
    $part = $zip.GetEntry('word/document.xml')
    if (!$part -or $part.Length -gt 8MB) { throw 'docx' }
    $settings = [Xml.XmlReaderSettings]::new()
    $settings.XmlResolver = $null
    $settings.DtdProcessing = 'Prohibit'
    $settings.MaxCharactersInDocument = 8MB
    $settings.CloseInput = $true
    $reader = [Xml.XmlReader]::Create($part.Open(), $settings)
    $result = [Text.StringBuilder]::new()
    $cell = $false
    while ($reader.Read()) {
      if ($reader.NodeType -eq 'Element') {
        switch ($reader.LocalName) {
          't'   { [void]$result.Append($reader.ReadString()) }
          'tc'  { $cell = $true }
          'tab' { [void]$result.Append("`t") }
          'br'  { [void]$result.AppendLine() }
        }
      } elseif ($reader.NodeType -eq 'EndElement') {
        switch ($reader.LocalName) {
          'tc' { $cell = $false; [void]$result.Append("`t") }
          'tr' { [void]$result.AppendLine() }
          'p'  { if (!$cell) { [void]$result.AppendLine() } }
        }
      }
      if ($result.Length -gt 80000) { throw 'text-limit' }
    }
    return $result.ToString().Trim()
  } finally {
    if ($reader) { $reader.Dispose() }
    $zip.Dispose()
  }
}

$methods = [System.WindowsRuntimeSystemExtensions].GetMethods()
$asAction = $methods | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1
$asTask = $methods | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Wait-Result($op, $type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  return $task.GetAwaiter().GetResult()
}

function Read-Image($stream) {
  $stream.Seek(0)
  $decoder = Wait-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $longest = [Math]::Max($decoder.PixelWidth, $decoder.PixelHeight)
  if ([double]$decoder.PixelWidth * $decoder.PixelHeight -gt 36000000 -or $longest -gt 16000) { throw 'pixels' }
  $scale = [Math]::Min(2.0, [Math]::Min(2300, [Windows.Media.Ocr.OcrEngine]::MaxImageDimension) / $longest)
  $transform = New-Object Windows.Graphics.Imaging.BitmapTransform
  $transform.ScaledWidth = $decoder.PixelWidth * $scale
  $transform.ScaledHeight = $decoder.PixelHeight * $scale
  $op = $decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,
    [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied, $transform,
    [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation,
    [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)
  $bitmap = Wait-Result $op ([Windows.Graphics.Imaging.SoftwareBitmap])
  try {
    $result = Wait-Result ($script:ocr.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    # WinRT often returns columns of a table before the remaining cells of row one.
    $boxes = foreach ($line in $result.Lines) {
      $words = @($line.Words)
      if ($words.Count) {
        $box = $words[0].BoundingRect
        if ($words.Count -eq 1 -and $words[0].Text.Length -eq 1 -and $box.X -lt $bitmap.PixelWidth * 0.02) { continue }
        [pscustomobject]@{ X = $box.X; Y = $box.Y + $box.Height/2; Height = $box.Height; Text = $words.Text -join '' }
      }
    }
    $text = [Text.StringBuilder]::new()
    $row = @()
    foreach ($b in ($boxes | Sort-Object Y)) {
      if ($row.Count -and ($b.Y - $row[0].Y) -gt [Math]::Max($b.Height, $row[0].Height) * 0.55) {
        [void]$text.AppendLine((($row | Sort-Object X).Text -join "`t"))
        $row = @()
      }
      $row += $b
    }
    if ($row.Count) { [void]$text.AppendLine((($row | Sort-Object X).Text -join "`t")) }
    return $text.ToString().Trim()
  } finally { $bitmap.Dispose() }
}

function Read-Pdf($stream) {
  $pdf = Wait-Result ([Windows.Data.Pdf.PdfDocument]::LoadFromStreamAsync($stream)) ([Windows.Data.Pdf.PdfDocument])
  if ($pdf.PageCount -gt $script:remaining) { throw 'pages' }
  $script:remaining -= $pdf.PageCount
  for ($i=0; $i -lt $pdf.PageCount; $i++) {
    $page = $pdf.GetPage($i)
    $target = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    try {
      $options = New-Object Windows.Data.Pdf.PdfPageRenderOptions
      $factor = 2000.0 / [Math]::Max($page.Size.Width, $page.Size.Height)
      $options.DestinationWidth = [Math]::Max(1, $page.Size.Width * $factor)
      $options.DestinationHeight = [Math]::Max(1, $page.Size.Height * $factor)
      $action = $page.RenderToStreamAsync($target, $options)
      [void]$asAction.Invoke($null, @($action)).GetAwaiter().GetResult()
      Read-Image $target
    } finally { $page.Dispose(); $target.Dispose() }
  }
}

function Read-Notice($file) {
  $bytes = [Convert]::FromBase64String($file.base64)
  if ($file.type -eq 'docx') { return Read-Docx $bytes }
  if (!$script:ocr) {
    $null = [Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
    $null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime]
    $null = [Windows.Graphics.Imaging.SoftwareBitmap,Windows.Foundation,ContentType=WindowsRuntime]
    $null = [Windows.Graphics.Imaging.BitmapTransform,Windows.Foundation,ContentType=WindowsRuntime]
    $null = [Windows.Graphics.Imaging.BitmapPixelFormat,Windows.Foundation,ContentType=WindowsRuntime]
    $null = [Windows.Graphics.Imaging.BitmapAlphaMode,Windows.Foundation,ContentType=WindowsRuntime]
    $null = [Windows.Graphics.Imaging.ExifOrientationMode,Windows.Foundation,ContentType=WindowsRuntime]
    $null = [Windows.Graphics.Imaging.ColorManagementMode,Windows.Foundation,ContentType=WindowsRuntime]
    $null = [Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]
    $null = [Windows.Data.Pdf.PdfPageRenderOptions,Windows.Data.Pdf,ContentType=WindowsRuntime]
    $null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
    $null = [Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
    $zh = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | Where-Object { $_.LanguageTag -like 'zh*' } | Select-Object -First 1
    if (!$zh) { throw 'ocr' }
    $script:ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($zh)
  }
  $source = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  $writer = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForWrite($source)
  try {
    $writer.Write($bytes, 0, $bytes.Length)
    $writer.Flush()
    $source.Seek(0)
    if ($file.type -eq 'pdf') { Read-Pdf $source } else { Read-Image $source }
  } finally { $writer.Dispose(); $source.Dispose() }
}

$script:remaining = 12
try {
  $files = [Console]::In.ReadToEnd() | ConvertFrom-Json
  $messages = foreach ($file in $files) {
    $pages = @(Read-Notice $file)
    if (!$pages.Count -or $pages -contains '') { throw 'empty' }
    $pages -join "`n`n"
  }
  [Console]::Write((@{ texts = @($messages) } | ConvertTo-Json -Compress))
} catch {
  $reason = $_.Exception.Message
  if ($reason -notin 'docx','empty','pages','ocr','pixels','text-limit') { $reason = 'format' }
  [Console]::Write((@{ error = $reason } | ConvertTo-Json -Compress))
}
