# Pitboss v1.7

**IPWEA stormwater pits and manholes, Civilmart headwalls and Humes concrete pipes, as ACIS 3D solids, straight into CAD.**

Pitboss (formerly Mosh Pit) is a single-page tool that builds Queensland IPWEA stormwater pits and manholes,
Civilmart precast headwalls and Humes steel reinforced concrete pipes as **ACIS 3D solids in
DXF** (R2010) for AutoCAD, Civil 3D and BricsCAD.

**Live tool:** open `index.html` (on GitHub Pages it is the page at this folder's URL).
Everything runs in the browser: nothing is uploaded anywhere, it works offline once
loaded, and your last settings are remembered in the browser.

## DWG

Every download is also offered as a DWG (AutoCAD 2018 format): the DXF is written in the page as a DWG by acadrust
(https://github.com/hakanaktt/acadrust, Mozilla Public License 2.0, compiled to WebAssembly and bundled in `index.html`;
its loader is `src/vendor/dwgkit.js`). AutoCAD notes on opening that the file was not saved by an Autodesk program: that is
expected, choose to continue.

## Password

The page opens on a black screen with a password prompt; the tool appears once the right
password is entered (it asks again each time the page is opened). Only a SHA-256 hash of the
password is kept in the page. This keeps casual visitors out; it is not real security, since
the page and its source are public.

## Look and layout

Pitboss shares Groundwork's workspace so the two read as one suite: the same dark palette,
terracotta accent and narrow type, a menu bar (File, View, Help), a top bar with the brand mark
and a product switch (pits & manholes, headwalls, pipes) plus Export, a rail of step shortcuts,
numbered steps in the side panel (one open at a time, with Back and Next), the 3D view in the
middle with a zoom box, view tools and the summary on the right, and a status bar. On a phone
the model has the screen and the steps open in a drawer from the menu button.

## What it builds

- Kerb inlet gully, lip in line (DS-063) with the DS-061 lintel and DS-062 grate & frame
- Kerb inlet gully, kerb in line (DS-060)
- Anti-ponding gully (DS-068)
- Field inlet pit (DS-050 style)
- Access chambers: circular (DS-010 table) and rectangular, with roof slab and access opening
- Optional circular or rectangular chamber under gully pits
- RS-080 kerb & channel transitions (barrier, semi-mountable, mountable)
- Pipe holes on any wall (square or skewed), pipe stubs, invert points
- Export as hollow concrete structure or solid envelope, in mm or m, as a block or
  plain solids at given coordinates, plus a 3DFACE mesh fallback
- Optional 2D plan view: the visible edges seen from straight above, as LINEs on their own
  layer in a `<block>_PLAN` block, inserted at elevation 0 whatever the level of the model
- Every 3D layer in the exported DXF is set not to plot; only the plan view layer plots

## Headwalls (Civilmart)

Switch the panel to **Headwalls** to build Civilmart precast headwalls (catalogue pp.30–31):

- **Q-Seal** HWQS-37C to HWQS-10C and the TMR unit HWP1-12C-TMR, from the catalogue
  A–G dimensions: double back wall with a 250 pour void, splayed wings, apron
- **Pipe headwalls** HWP1 (heavy duty) and HWPL1 (light duty): the catalogue gives only the
  pipe size and cut-out, so the body is the same-size Q-Seal envelope with a single back wall
  and these are marked indicative
- Optional pipe stub sitting on the cut-out invert, snap points at the pipe invert, cut-out
  invert and apron top, base point at the pipe invert or the underside on the back face

## Pipes (Humes RCP)

Switch the panel to **Pipes** to build a reinforced concrete pipe from the Humes *Concrete Pipe
Reference Manual*. Pick the joint type, then the load class, then the size:

- **Flush joint** (Table 3.1, DN300–DN3600): interlocking stepped joint, optional external band
  shown in its installed position over the downstream joint
- **RRJ belled socket** (Table 4.2, DN300–DN1800): every socket profile in the table
  (pipe OD, socket OD A, bell length G, taper H), optional rubber ring on the spigot
- **RRJ in-wall / skid joint** (Table 4.3, DN1200–DN3600), optional rubber ring
- Load classes 2, 3, 4 (standard) and 6, 8, 10 (super), with the table ID, OD and mass, the
  Table 2.1 test loads, joint deflection, laying gaps and jointing loads in the summary
- Effective length (2.44 m or 3.0 m by default) and grade; base point at the internal invert at
  the socket shoulder, snap points at both inverts, the obvert and the next pipe's insertion point

Barrel ID and OD and the socket dimensions are the table values. The joint details (flush joint
interlock, socket bore, spigot groove, in-wall recess, ring) are proportioned from the manual's
joint figures and are indicative. Jointed pipes have been checked not to clash at zero, nominal
and maximum laying gaps for every size and class.

## Rebuilding from source

The sources are in `src/`. With Node and Python 3:

```
cd src
npm install
python3 build.py      # writes ../index.html
```

## Notes

Dimensions follow the IPWEA Queensland standard drawings as interpreted for this tool.
Check the output against the current standard drawings, the project drawings and the
local council's requirements before relying on it. Not affiliated with or endorsed by IPWEA, Civilmart or Humes.

## Third-party

The geometry kernel is [manifold-3d](https://github.com/elalish/manifold) 3.5.5,
Apache License 2.0 (see `LICENSE-manifold-3d.txt`), bundled inside `index.html`.

---

Created by James Blyth using Claude.
