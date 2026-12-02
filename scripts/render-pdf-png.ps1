# Renders page 1 of a PDF to PNG using Windows' built-in PDF engine
# (Windows.Data.Pdf), so no extra tools are needed.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/render-pdf-png.ps1 in.pdf out.png [dpi]
#
# Called by scripts/test-cover-geometry.mjs to produce scripts/output/cover-check.png.
param(
  [Parameter(Mandatory = $true)][string]$InPdf,
  [Parameter(Mandatory = $true)][string]$OutPng,
  [int]$Dpi = 150
)
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
})[0]

function Wait-Op($op, [Type]$resultType) {
  $task = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op))
  $task.Wait() | Out-Null
  $task.Result
}
function Wait-Action($op) {
  $task = $asTaskAction.Invoke($null, @($op))
  $task.Wait() | Out-Null
}

$inFull = (Resolve-Path $InPdf).Path
$file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($inFull)) ([Windows.Storage.StorageFile])
$pdf  = Wait-Op ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
$page = $pdf.GetPage(0)

$opts = New-Object Windows.Data.Pdf.PdfPageRenderOptions
# Page size is reported in DIPs (1/96in).
$opts.DestinationWidth  = [uint32][math]::Round($page.Size.Width  * $Dpi / 96)
$opts.DestinationHeight = [uint32][math]::Round($page.Size.Height * $Dpi / 96)

$stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
Wait-Action ($page.RenderToStreamAsync($stream, $opts))

$outFull = [System.IO.Path]::GetFullPath($OutPng)
$net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream.GetInputStreamAt(0))
$fs = [System.IO.File]::Create($outFull)
$net.CopyTo($fs)
$fs.Close()
$page.Dispose()
Write-Output "Rendered $InPdf -> $outFull ($($opts.DestinationWidth)x$($opts.DestinationHeight))"
