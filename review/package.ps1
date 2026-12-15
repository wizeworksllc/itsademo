$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../recordings/review')).Path
$names = 'index.html','01-LinkedIn.mp4','02-TikTok.mp4','03-Google.mp4','04-Meta.mp4'
$files = $names | ForEach-Object { Join-Path $root $_ }
$staged = Join-Path $root ('edit/review-' + [guid]::NewGuid().ToString('N') + '.zip')
$destination = Join-Path $root 'RocketEase-review-drafts.zip'
Compress-Archive -LiteralPath $files -DestinationPath $staged -CompressionLevel NoCompression
$archive = [System.IO.Compression.ZipFile]::OpenRead($staged)
try {
    if (Compare-Object $names $archive.Entries.FullName -CaseSensitive) {
        throw 'Archive contents differ from the four drafts and offline player.'
    }
    foreach ($entry in $archive.Entries) {
        $source = Get-FileHash -LiteralPath (Join-Path $root $entry.Name)
        $stream = $entry.Open()
        try {
            if ((Get-FileHash -InputStream $stream).Hash -ne $source.Hash) {
                throw "Archive verification failed for $($entry.Name)"
            }
        } finally { $stream.Dispose() }
    }
} finally { $archive.Dispose() }
if (Test-Path -LiteralPath $destination) {
    $backup = Join-Path $root ('edit/previous-' + [guid]::NewGuid().ToString('N') + '.zip')
    [System.IO.File]::Replace($staged,$destination,$backup)
} else {
    [System.IO.File]::Move($staged,$destination)
}
Get-Item -LiteralPath $destination | Select-Object Name,Length
