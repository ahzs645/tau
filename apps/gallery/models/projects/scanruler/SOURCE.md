# ScanRuler

This is a custom gallery model based on the supplied Handle.stl and Midfoot.stl. The project pairs them using their measured mounting patterns. The name refers to the reference project. CNC Kitchen did not author these adaptations.

The Handle.dat and Midfoot.dat files hold zlib-compressed mesh records in millimetres. The converter in stock.js separates the original bore walls from their caps so the builder can reuse the surrounding mesh without drilling into intersecting plugs. The original geometry and any source rights remain with their respective owners.

- Insert pilot dimensions come from [CNC Kitchen ScanRuler](https://github.com/CNCKitchen/ScanRuler/blob/9eec7ae44e5f044f42aaadfa5fce210ade3f9378/plugins/reverse/core/inserts.ts).
- Nut dimensions and pitch were checked against [FreeCAD Fasteners Workbench](https://github.com/shaise/FreeCAD_FastenersWB/tree/101c030a2d86cd9481f981e7efb92a7313135356/FsData).
- The P1S profile uses settings from the supplied Bambu Studio projects with identifying fields removed. The gallery uses Manifold, glTF Transform and fflate at the versions pinned by Tau.

## Choose a setup

Choose **Scan ruler** to change the joint or switch on **Handle arms**. Choose **Original parts** to print a stock part or enable **Customize fasteners** for separate face and end options.

Side entry and top entry split the 160 mm Midfoot into a middle and two different arms. For side entry, fit the hardware to the arms and slide both rails in from the chosen edge up to their stops. For top entry, lower each tongue onto the ledges in its socket. Lock each joint with one screw.

Handle arms attach two grips to the middle. Feed the rails into the end grooves and align the outside access holes. Use two screws per grip. Remove every screw before withdrawing an arm.

Face and end fasteners modify the mounting pairs of the original parts independently. This layout supports removable carriers containing two nuts each. The full plate includes two end carriers when selected. A single end coupon uses one carrier.

## Check a print

Open the optimized 3MF as a project in Bambu Studio. Confirm the P1S, 0.4 mm nozzle, PETG, textured PEI and temperature limits for your spool. The projects contain settings and separate parts. Slice and inspect the bridges, supports, brim and fastener pockets before printing. Geometry-only exports omit printer settings and support painting.

Print at 100% scale. Start with the clearance gauges for side entry and a fit test for the actual joint. One, two and three marks indicate 0.15, 0.20 and 0.25 mm per side. Check nut dimensions, pilot diameter, screw projection and driver access against your hardware. Digital checks cannot establish printed strength or a load rating.

## H2S phone rig

Choose **Phone rig** and switch the crossbar, handles and camera mount on or off. Expand the plate by enabling a group, then choose each handle, the ¼″-20 deck or the tripod nut keeper individually. Re-enabling a group restores its selection. The crossbar is 210 mm long. Only the selected printable parts go into STL and 3MF. The assembly and exploded views include the corresponding center hardware for orientation.

This version takes slot-in M3 hex nuts. The ¼″-20 × ½″ socket head screw points up through the deck with 4.1 mm exposed. Use a clamp or camera adapter with a compatible socket. There is no model-specific DJI quick release. A separate ¼″-20 hex nut fits in the bar under the keeper for the tripod. Check thread depth, test unloaded and use a tether.

The H2S.dat ZIP contains the five phone rig parts and their support painting. Each part has little-endian float32 XYZ vertices in millimetres, uint32 triangle indices and optional support painting bytes in triangle order. The cap screw and tripod nut are separate inspection meshes. The project settings use Bambu Studio 02.09.02.65, Generic PETG, a 0.4 mm nozzle and textured PEI. The profile uses 0.20 mm layers. Check your installed plate and filament before slicing.
