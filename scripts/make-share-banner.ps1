Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$source = [System.Drawing.Image]::FromFile((Join-Path $PSScriptRoot 'share-scene.jpg'))
$canvas = [System.Drawing.Bitmap]::new(1200, 630)
$g = [System.Drawing.Graphics]::FromImage($canvas)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
try {
    $crop = [System.Drawing.Rectangle]::new(0, 55, 1800, 945)
    $dest = [System.Drawing.Rectangle]::new(0, 0, 1200, 630)
    $g.DrawImage($source, $dest, $crop, [System.Drawing.GraphicsUnit]::Pixel)
    $shade = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
        [System.Drawing.Rectangle]::new(0, 0, 620, 630),
        [System.Drawing.Color]::FromArgb(245, 8, 18, 26),
        [System.Drawing.Color]::FromArgb(0, 8, 18, 26),
        [System.Drawing.Drawing2D.LinearGradientMode]::Horizontal)
    $g.FillRectangle($shade, 0, 0, 620, 630)
    $lime = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#d6ff39'))
    $white = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
    $muted = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#d4dee4'))
    $label = [System.Drawing.Font]::new('Arial', 17, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $title = [System.Drawing.Font]::new('Impact', 98, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $sub = [System.Drawing.Font]::new('Arial', 23, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $small = [System.Drawing.Font]::new('Arial', 13, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $points = [System.Drawing.Point[]]@(
        [System.Drawing.Point]::new(48, 103), [System.Drawing.Point]::new(72, 72),
        [System.Drawing.Point]::new(82, 72), [System.Drawing.Point]::new(59, 103))
    $g.FillPolygon($lime, $points)
    $points = [System.Drawing.Point[]]@(
        [System.Drawing.Point]::new(65, 103), [System.Drawing.Point]::new(82, 80),
        [System.Drawing.Point]::new(96, 103), [System.Drawing.Point]::new(84, 103),
        [System.Drawing.Point]::new(80, 96), [System.Drawing.Point]::new(73, 96))
    $g.FillPolygon($lime, $points)
    $g.DrawString('3D MOTORCYCLE GAME', $label, $lime, 108, 79)
    $g.DrawString('APEX', $title, $white, 42, 151)
    $g.DrawString('RIDE', $title, $lime, 42, 245)
    $g.FillRectangle($lime, 49, 369, 46, 4)
    $g.DrawString('Mountain racing', $sub, $white, 47, 392)
    $g.DrawString('Ride with friends in your browser', $label, $muted, 48, 429)
    $g.DrawString('Road © OpenStreetMap contributors', $small, $muted, 48, 596)
    $encoder = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
    $parameters = [System.Drawing.Imaging.EncoderParameters]::new(1)
    $parameters.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, [long]92)
    $canvas.Save((Join-Path $root 'public/share-banner.jpg'), $encoder, $parameters)
    $parameters.Dispose()
    foreach ($item in @($shade, $lime, $white, $muted, $label, $title, $sub, $small)) { $item.Dispose() }
} finally {
    $g.Dispose()
    $canvas.Dispose()
    $source.Dispose()
}
