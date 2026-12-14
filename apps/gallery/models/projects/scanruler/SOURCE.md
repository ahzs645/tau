# ScanRuler

This is a custom gallery model based on the supplied Handle.stl and Midfoot.stl. The project pairs them using their measured mounting patterns. The name refers to the reference project. CNC Kitchen did not author these adaptations.

The Handle.dat and Midfoot.dat files hold zlib-compressed mesh records in millimetres. The converter in stock.js separates the original bore walls from their caps so the builder can reuse the surrounding mesh without drilling into intersecting plugs. The original geometry and any source rights remain with their respective owners.

- Insert pilot dimensions come from [CNC Kitchen ScanRuler](https://github.com/CNCKitchen/ScanRuler/blob/9eec7ae44e5f044f42aaadfa5fce210ade3f9378/plugins/reverse/core/inserts.ts).
- Nut dimensions and pitch were checked against [FreeCAD Fasteners Workbench](https://github.com/shaise/FreeCAD_FastenersWB/tree/101c030a2d86cd9481f981e7efb92a7313135356/FsData).
- The P1S profile uses settings from the supplied Bambu Studio projects with identifying fields removed. The gallery uses Manifold, glTF Transform and fflate at the versions pinned by Tau.

## Mounts

Switch **Phone mount** and **DJI Pocket holder** on independently. Under **Frame**, set **Bar type** to **Fixed · 160 mm** for the original bar with its integrated cradle, or **Adjustable** for a 190–320 mm bar. The adjustable bar starts at 210 mm and accepts either a built-in or a removable holder. Both use the curved walls, openings and retaining lips from the supplied Midfoot. Check the fit with your camera, including any case. The reference does not establish compatibility with every Pocket generation.

Both phone decks take an existing clamp with a ¼″-20 bottom socket. Insert a ¼″-20 × ½″ socket head screw from below before installing the deck. Check the actual screw projection against the usable thread depth. Nominal projection is 4.1 mm. With both mounts installed, start with the phone upright and check the clamp width, cables and gimbal sweep. The mount centers are 62 mm apart on the fixed bar. With **Auto gap** on the adjustable bar, divide the length by two and subtract 39 mm. A 210 mm bar gives 66 mm of separation and a 240 mm bar gives 81 mm. Test unloaded and use a tether.

## 160 mm bar · P1S

Under **Arms**, choose a dovetail, **Handle arms** or **Original parts**. With original parts you can customize the face and end hardware. The phone deck uses the original face pair, so custom face hardware is available when the phone mount is off. Install the deck after securing the joints. Flip it over and use two M3 × 30 screws from below the bar and M3 hex nuts in its top pockets.

Side entry and top entry split the 160 mm Midfoot into a middle and two different arms. For side entry, fit the hardware to the arms and slide both rails in from the chosen edge up to their stops. For top entry, lower each tongue onto the ledges in its socket. Lock each joint with one screw.

Handle arms attach two grips to the middle. Feed the rails into the end grooves and align the outside access holes. Use two screws per grip. Remove every screw before withdrawing an arm.

Face and end fasteners modify the mounting pairs of the original parts independently. This layout supports removable carriers containing two nuts each. The full plate includes two end carriers when selected. A single end coupon uses one carrier.

## Check a print

Open the optimized 3MF as a project in Bambu Studio. Confirm the selected P1S or H2S, 0.4 mm nozzle, PETG, textured PEI and temperature limits for your spool. The projects contain settings and separate parts. Slice and inspect the bridges, supports, brim and fastener pockets before printing. Geometry-only exports omit printer settings and support painting.

Print at 100% scale. Start with the clearance gauges for side entry and a fit test for the actual joint. One, two and three marks indicate 0.15, 0.20 and 0.25 mm per side. Check nut dimensions, pilot diameter, screw projection and driver access against your hardware. Digital checks cannot establish printed strength or a load rating.

## Adjustable bar · H2S

Switch the crossbar, left and right handles, tripod nut keeper and mounts on or off. Set **Length (mm)** to the end-to-end length of the crossbar, excluding the grips. The phone deck and tripod socket move as one unit. The grip joints and screw seats keep their original dimensions. STL and 3MF include only selected printable parts. GLB saves the selected view, including any preview hardware.

With both mounts enabled, **Frame → Mount gap (mm)** sets the clear distance between the facing edges of the 60 mm phone deck and the 44 mm Pocket base. Add 52 mm to get center spacing. **Auto gap** keeps the phone deck and tripod socket centered, giving a gap of half the bar length minus 91 mm. Editing the gap turns off automatic spacing. Turn it back on to recenter.

The gap runs from 4 mm to the bar length minus 167 mm. This leaves 39 mm from the Pocket center to its end and at least 76 mm from the phone center to the opposite end for the slots and grip joint. Shortening the bar reduces a manual gap if necessary. Changing the holder side mirrors the layout. With a single mount the socket returns to the center. Check the balance on the tripod, particularly with a large offset.

With **DJI Pocket holder** enabled under **Mounts**, choose **Attachment** and **Holder side**. The holder center sits 39 mm from the chosen end.

- **Built-in** prints the cradle and bar as one part. Its floor sits 10 mm lower than the bolt-on floor. No M5 hardware is needed.
- **Bolt-on** prints a removable holder that fits either side. Attach it with two M5 × 20 socket-head screws through opposite slots from below. Use 1 mm thick washers with a 12 mm outside diameter under the heads and two M5 hex nuts in the floor pockets. Confirm that neither screw projects above the floor before inserting a camera.
- Flip the phone deck and use four M3 × 20 socket-head screws, four 0.5 mm thick washers with a 7 mm outside diameter and four M3 hex nuts. Trap a ¼″-20 steel nut in the bar under the keeper for the tripod.
- Secure each grip with two M3 × 12 socket-head screws and two M3 hex nuts.

The H2S.dat ZIP contains the five base rig parts and their support painting. The mounts.js module builds the adjustable bar, both Pocket holder options and the compact phone deck. Each part has little-endian float32 XYZ vertices in millimetres, uint32 triangle indices and optional support painting bytes in triangle order. The cap screw and tripod nut are separate inspection meshes. The project settings use Bambu Studio 02.09.02.65, Generic PETG, a 0.4 mm nozzle and textured PEI. The profile uses 0.20 mm layers. Check your installed plate and filament before slicing.
