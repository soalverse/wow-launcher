// The game's own icon, read from the copy of WoW on this computer, so none of Blizzard's artwork ships with the plugin.
const { execFile } = require('node:child_process');

const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -Namespace Win -Name Icons -MemberDefinition '[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern uint PrivateExtractIcons(string file, int index, int w, int h, IntPtr[] icons, uint[] ids, uint count, uint flags);'
$found = New-Object IntPtr[] 1
if ([Win.Icons]::PrivateExtractIcons($env:WOWLAUNCHER_EXE, 0, 256, 256, $found, (New-Object uint32[] 1), 1, 0) -lt 1 -or $found[0] -eq [IntPtr]::Zero) { exit 1 }
$key = New-Object Drawing.Bitmap 144, 144
$g = [Drawing.Graphics]::FromImage($key)
$g.InterpolationMode = 'HighQualityBicubic'
$g.Clear([Drawing.Color]::FromArgb(20, 26, 38))
$g.DrawImage([Drawing.Icon]::FromHandle($found[0]).ToBitmap(), 20, 6, 104, 104)
$out = New-Object IO.MemoryStream
$key.Save($out, [Drawing.Imaging.ImageFormat]::Png)
[Convert]::ToBase64String($out.ToArray())`;

const cache = new Map();

// Resolves to an image for the key, or null if the icon can't be read.
function gameIcon(exe) {
  if (!cache.has(exe)) {
    cache.set(exe, new Promise((resolve) => {
      execFile('powershell.exe', ['-NoProfile', '-Command', SCRIPT], { windowsHide: true, timeout: 20000, env: { ...process.env, WOWLAUNCHER_EXE: exe } }, (error, out) => {
        const image = String(out).trim();
        if (error || !image) { cache.delete(exe); resolve(null); } else resolve(`data:image/png;base64,${image}`);
      });
    }));
  }
  return cache.get(exe);
}

module.exports = { gameIcon };
