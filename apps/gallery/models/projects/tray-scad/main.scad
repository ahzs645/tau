use <Untitled-1.scad>

base_length = 150;
base_width = 100;
base_height = 50;
hole_diameter = 20;
hole_depth = 10;
rows = 4;
columns = 4;
row_spacing = 30;
column_spacing = 30;
center_hole = true;
center_hole_diameter = 40;

tube_rack(
    base_length = base_length,
    base_width = base_width,
    base_height = base_height,
    hole_diameter = hole_diameter,
    hole_depth = hole_depth,
    rows = rows,
    columns = columns,
    row_spacing = row_spacing,
    column_spacing = column_spacing,
    center_hole = center_hole,
    center_hole_diameter = center_hole_diameter
);
