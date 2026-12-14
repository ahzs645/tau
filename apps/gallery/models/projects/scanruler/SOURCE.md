# ScanRuler

This is a custom gallery model based on the supplied Handle.stl and Midfoot.stl. The project pairs them using their measured mounting patterns. The name refers to the reference project. CNC Kitchen did not author these adaptations.

The two .dat files hold zlib-compressed mesh records in millimetres. The converter in stock.js separates the original bore walls from their caps so the builder can reuse the surrounding mesh without drilling into intersecting plugs. The original geometry and any source rights remain with their respective owners.

- Insert pilot dimensions come from [CNC Kitchen ScanRuler](https://github.com/CNCKitchen/ScanRuler/blob/9eec7ae44e5f044f42aaadfa5fce210ade3f9378/plugins/reverse/core/inserts.ts).
- Nut dimensions and pitch were checked against [FreeCAD Fasteners Workbench](https://github.com/shaise/FreeCAD_FastenersWB/tree/101c030a2d86cd9481f981e7efb92a7313135356/FsData).
- The P1S profile uses settings from the supplied Bambu Studio projects with identifying fields removed. The gallery uses Manifold, glTF Transform and fflate at the versions pinned by Tau.

## Choose a joint

Side entry and top entry split the 160 mm Midfoot into a middle and two different arms. For side entry, fit the hardware to the arms and slide both rails in from the chosen edge up to their stops. For top entry, lower each tongue onto the ledges in its socket. Lock each joint with one screw.

Handle arms attach two grips to the middle. Feed the rails into the end grooves and align the outside access holes. Use two screws per grip. Remove every screw before withdrawing an arm.

Face and end fasteners modify the mounting pairs of the original parts independently. This layout supports removable carriers containing two nuts each. The full plate includes two end carriers when selected. A single end coupon uses one carrier.

## Check a print

Open the optimized 3MF as a project in Bambu Studio. Confirm the P1S, 0.4 mm nozzle, PETG, textured PEI and temperature limits for your spool. The projects contain settings and separate parts. Slice and inspect the bridges, supports, brim and fastener pockets before printing. Geometry-only exports omit printer settings and support painting.

Print at 100% scale. Start with the clearance gauges for side entry and a fit test for the actual joint. One, two and three marks indicate 0.15, 0.20 and 0.25 mm per side. Check nut dimensions, pilot diameter, screw projection and driver access against your hardware. Digital checks cannot establish printed strength or a load rating.

## H2S phone rig

Choose **Phone rig · H2S** for the fixed 210 mm crossbar, two grips, ¼″-20 clamp deck, tripod nut keeper and optional 22-tooth comb. Choose a part under **Print plate** for a single item, or use **Choose parts** to build any set with the switches. The assembly and exploded views show the two center fasteners for orientation. Only the selected printable parts go into STL and 3MF.

This version takes slot-in M3 hex nuts. The ¼″-20 × ½″ socket head screw points up through the deck with 4.1 mm exposed. Use a clamp or camera adapter with a compatible socket. There is no model-specific DJI quick release. A separate ¼″-20 hex nut fits in the bar under the keeper for the tripod. Check thread depth, test unloaded and use a tether.

The H2S.dat ZIP contains mesh data from the checked Phone-Rig-Comb-H2S.3mf project (SHA-256 7a4cf1d16c6f82cea2b4b3ac3e3d2eb9f383db8d0003b50348cfc31e1c0e71d2). Each part has little-endian float32 XYZ vertices in millimetres, uint32 triangle indices and optional support painting bytes in triangle order. The cap screw and tripod nut are separate inspection meshes. The project settings use Bambu Studio 02.09.02.65, Generic PETG, a 0.4 mm nozzle and textured PEI. Keep the height ranges for the comb. Check your installed plate and filament before slicing.
