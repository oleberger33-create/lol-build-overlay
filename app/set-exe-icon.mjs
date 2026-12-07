// Setzt Icon + Versionsinfo in die Windows-EXE (ohne Wine)
import fs from 'fs';
import * as ResEdit from 'resedit';
import * as PELibrary from 'pe-library';
const [exePath, icoPath, version] = process.argv.slice(2);
const exe = PELibrary.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
const res = PELibrary.NtExecutableResource.from(exe);
const ico = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const gid = groups.length ? groups[0].id : 1, lang = groups.length ? groups[0].lang : 1033;
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, gid, lang, ico.icons.map((i) => i.data));
const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
const [a, b, c] = version.split('.').map(Number);
vi.setFileVersion(a, b, c, 0, 1033); vi.setProductVersion(a, b, c, 0, 1033);
vi.setStringValues({ lang: 1033, codepage: 1200 }, {
  FileDescription: 'LoL Build Overlay', ProductName: 'LoL Build Overlay', CompanyName: 'Ole',
  OriginalFilename: 'LoL Build Overlay.exe', InternalName: 'LoL Build Overlay', LegalCopyright: 'Ole',
  FileVersion: version, ProductVersion: version
});
vi.outputToResourceEntries(res.entries);
res.outputResource(exe);
fs.writeFileSync(exePath, Buffer.from(exe.generate()));
console.log('Icon gesetzt:', exePath, 'Gruppe', gid);
