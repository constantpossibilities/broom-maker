# Draws the icon in every size Windows asks for and writes icon.ico.   icon.ps1 [a .png of the largest]
Add-Type -AssemblyName System.Drawing
function P($x, $y) { New-Object Drawing.PointF $x, $y }
$frames = foreach ($s in 256, 128, 64, 48, 32, 24, 16) {
  $big = New-Object Drawing.Bitmap 1024, 1024
  $g = [Drawing.Graphics]::FromImage($big); $g.SmoothingMode = 'AntiAlias'
  $small = $s -le 32
  # a leaning slab, like the buttons in the tool
  $slab = New-Object Drawing.Drawing2D.GraphicsPath
  $slab.AddPolygon([Drawing.PointF[]]@((P 200 40), (P 1004 40), (P 824 984), (P 20 984)))
  $sky = New-Object Drawing.Drawing2D.LinearGradientBrush (New-Object Drawing.Point 0, 0), (New-Object Drawing.Point 0, 1024), ([Drawing.Color]::FromArgb(255, 12, 22, 40)), ([Drawing.Color]::FromArgb(255, 48, 80, 112))
  $g.FillPath($sky, $slab); $g.SetClip($slab)
  $g.TranslateTransform(540, 486); $g.RotateTransform(-38)
  # twigs: a bundle that swells and ends in points of different length, bright in the middle
  $n = if ($small) { 5 } else { 11 }
  foreach ($k in (0..($n - 1) | Sort-Object { - [math]::Abs($_ - ($n - 1) / 2) })) {
    $t = 2 * $k / ($n - 1) - 1                                # -1 to 1 across the bundle
    $far = -500 + 90 * [math]::Abs($t) + 46 * ($k % 2); $thick = if ($small) { 62 } else { 34 }
    $path = New-Object Drawing.Drawing2D.GraphicsPath
    $path.AddBezier((P -70 (56 * $t - 16)), (P -170 (150 * $t - $thick)), (P -300 (196 * $t - $thick)), (P $far (150 * $t + 10)))
    $path.AddBezier((P $far (150 * $t + 10)), (P -300 (196 * $t + $thick)), (P -170 (150 * $t + $thick)), (P -70 (56 * $t + 16)))
    $path.CloseFigure()
    $h = 1 - [math]::Abs($t)
    $fire = New-Object Drawing.Drawing2D.LinearGradientBrush (New-Object Drawing.Point -520, 0), (New-Object Drawing.Point -60, 0), ([Drawing.Color]::FromArgb(255, 255, [int](150 + 80 * $h), [int](40 + 80 * $h))), ([Drawing.Color]::FromArgb(255, [int](214 + 41 * $h), [int](58 + 40 * $h), 20))
    $g.FillPath($fire, $path)
  }
  $wood = New-Object Drawing.Pen ([Drawing.Color]::White), $(if ($small) { 92 } else { 58 }); $wood.EndCap = 'Round'; $wood.LineJoin = 'Round'
  $g.DrawCurve($wood, [Drawing.PointF[]]@((P -60 0), (P 120 16), (P 300 -26), (P 470 -14)))
  $g.FillRectangle((New-Object Drawing.SolidBrush ([Drawing.Color]::White)), -112, -78, 62, 156)
  $g.Dispose()
  $half = $big
  while ($half.Width -gt $s * 2) { $m = [int]($half.Width / 2); $t = New-Object Drawing.Bitmap $m, $m; $q = [Drawing.Graphics]::FromImage($t); $q.InterpolationMode = 'HighQualityBilinear'; $q.PixelOffsetMode = 'HighQuality'; $q.DrawImage($half, (New-Object Drawing.Rectangle 0, 0, $m, $m)); $q.Dispose(); $half = $t }
  $out = New-Object Drawing.Bitmap $s, $s; $q = [Drawing.Graphics]::FromImage($out); $q.InterpolationMode = 'HighQualityBicubic'; $q.PixelOffsetMode = 'HighQuality'; $q.DrawImage($half, (New-Object Drawing.Rectangle 0, 0, $s, $s)); $q.Dispose()
  $m = New-Object IO.MemoryStream
  if ($s -gt 64) { $out.Save($m, [Drawing.Imaging.ImageFormat]::Png) } else {   # the small ones as plain pixels, which every program can read
    $b = New-Object IO.BinaryWriter $m
    $b.Write([int]40); $b.Write([int]$s); $b.Write([int]($s * 2)); $b.Write([int16]1); $b.Write([int16]32); $b.Write([int]0); $b.Write([int]0); $b.Write([int]0); $b.Write([int]0); $b.Write([int]0); $b.Write([int]0)
    for ($y = $s - 1; $y -ge 0; $y--) { for ($x = 0; $x -lt $s; $x++) { $b.Write([int]$out.GetPixel($x, $y).ToArgb()) } }
    $b.Write((New-Object byte[] ([int]([math]::Ceiling($s / 32) * 4) * $s)))
  }
  [pscustomobject]@{ size = $s; data = $m.ToArray() }
}
$w = New-Object IO.BinaryWriter ([IO.File]::Create("$PSScriptRoot\icon.ico"))
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$frames.Count); $at = 6 + 16 * $frames.Count
foreach ($f in $frames) { $n = [byte]($f.size % 256); $w.Write($n); $w.Write($n); $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$f.data.Length); $w.Write([uint32]$at); $at += $f.data.Length }
foreach ($f in $frames) { $w.Write([byte[]]$f.data) }
$w.Close()
if ($args[0]) { [IO.File]::WriteAllBytes($args[0], $frames[0].data) }
