# Restored original model source

`original/grid.scad` is preserved byte for byte from [the original model repository](https://github.com/ahzs645/openscad-playgroundrack/blob/a822f3d96e6991cb67e980dd29771ba64c9ef2d4/Models/Saboteur%20card%20holder/grid.scad).

- Repository: `ahzs645/openscad-playgroundrack`
- Source commit: `a822f3d96e6991cb67e980dd29771ba64c9ef2d4`
- Original path: `Models/Saboteur card holder/grid.scad`
- Git blob SHA-1: `7cf96da1bb22bce76a8d5259bc042dfcefc350f9`

Commit `6961cb88964b01c11f3fbda015bdc943b7d98639` removed this source while adding a `main.scad` wrapper that still includes it. The Tau fork inherited that incomplete wrapper. This migration restores the original source so the existing entry point can execute without changing its geometry. Existing source comments and any attribution are retained. The original repository’s complete license and dependency notices are preserved byte for byte in `SOURCE_LICENSE.md` (Git blob `0cda52d9f6c6fd8dde2d3403e926bde18a571718`). The source has no individual license header; this migration does not relicense it.

The running `grid.scad` marks the three calculated dimensions as hidden so edits to card width, clearance, and wall height recalculate the frame.
