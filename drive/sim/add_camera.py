#!/usr/bin/env python3
"""Add a camera to rover_sim.urdf, without touching the file.

Reads   ~/olympus_ws/sim_models/rover_sim/urdf/rover_sim.urdf   (made by make_rover_sim_urdf.py)
Writes  a copy with:
    camera_link           fixed to base_footprint (x forward, y left, z up, REP 103)
    camera_optical_frame  fixed to camera_link (z forward, x right, y down)
    a Gazebo camera sensor on camera_link that publishes
        /camera/image_raw     and   /camera/camera_info
    with frame_id camera_optical_frame

marker_sim.launch.py (drive/sim) runs this every time, so the camera survives when it
regenerates rover_sim.urdf. When the real camera is known, put the measured
values in the PLACEHOLDER constants below (or pass them as launch arguments).

Usage by hand:
    python3 add_camera.py IN.urdf OUT.urdf --x 0.25 --z 0.40 --pitch 0.0
"""
import argparse
import math
import os
import sys
import xml.etree.ElementTree as ET

# ---------------------------------------------------------------------------
# PLACEHOLDER camera mounting: NOT MEASURED. The real camera position on
# Robotone is not known yet. Replace with measured values (metres, radians).
# Position is relative to base_footprint = the middle of the 4 wheels at the
# height of the CAD origin (check where that is relative to the ground!).
# ---------------------------------------------------------------------------
CAMERA_X = 0.25       # PLACEHOLDER: forward from the middle of the wheels
CAMERA_Y = 0.0        # PLACEHOLDER: + = left
CAMERA_Z = 0.40       # PLACEHOLDER: up from base_footprint
CAMERA_PITCH = 0.0    # PLACEHOLDER: tilt, + = looking DOWN (radians)

# PLACEHOLDER camera model: same as Irina's fake_camera.py (960x540, 60 deg).
# Replace with the real camera's resolution and field of view.
IMAGE_W, IMAGE_H = 960, 540
HFOV_DEG = 60.0
RATE_HZ = 15.0
NOISE_STDDEV = 0.007          # small image noise, like a real camera


def add_camera(urdf_in, urdf_out, x=CAMERA_X, y=CAMERA_Y, z=CAMERA_Z, pitch=CAMERA_PITCH,
               width=IMAGE_W, height=IMAGE_H, hfov_deg=HFOV_DEG, rate=RATE_HZ,
               parent="base_footprint"):
    tree = ET.parse(urdf_in)
    robot = tree.getroot()
    names = {l.get("name") for l in robot.findall("link")}
    if parent not in names:
        raise ValueError(f"{urdf_in} has no link '{parent}' (was it made by make_rover_sim_urdf.py?)")
    for n in ("camera_link", "camera_optical_frame"):
        if n in names:
            raise ValueError(f"{urdf_in} already has a link '{n}'")

    robot.append(ET.Comment(" camera added by add_camera.py: POSITION IS A PLACEHOLDER "
                            "unless set from measurements "))
    ET.SubElement(robot, "link", name="camera_link")
    j = ET.SubElement(robot, "joint", name="camera_joint", type="fixed")
    ET.SubElement(j, "origin", xyz=f"{x} {y} {z}", rpy=f"0 {pitch} 0")
    ET.SubElement(j, "parent", link=parent)
    ET.SubElement(j, "child", link="camera_link")

    ET.SubElement(robot, "link", name="camera_optical_frame")
    jo = ET.SubElement(robot, "joint", name="camera_optical_joint", type="fixed")
    ET.SubElement(jo, "origin", xyz="0 0 0", rpy=f"{-math.pi / 2} 0 {-math.pi / 2}")
    ET.SubElement(jo, "parent", link="camera_link")
    ET.SubElement(jo, "child", link="camera_optical_frame")

    # Gazebo cameras look along +x of their link, which is camera_link here.
    gz = ET.SubElement(robot, "gazebo", reference="camera_link")
    s = ET.SubElement(gz, "sensor", name="front_camera", type="camera")
    ET.SubElement(s, "always_on").text = "1"
    ET.SubElement(s, "update_rate").text = str(rate)
    ET.SubElement(s, "visualize").text = "true"
    ET.SubElement(s, "topic").text = "/camera/image_raw"
    ET.SubElement(s, "camera_info_topic").text = "/camera/camera_info"
    ET.SubElement(s, "gz_frame_id").text = "camera_optical_frame"
    cam = ET.SubElement(s, "camera")
    ET.SubElement(cam, "horizontal_fov").text = repr(math.radians(hfov_deg))
    img = ET.SubElement(cam, "image")
    ET.SubElement(img, "width").text = str(width)
    ET.SubElement(img, "height").text = str(height)
    ET.SubElement(img, "format").text = "R8G8B8"
    clip = ET.SubElement(cam, "clip")
    ET.SubElement(clip, "near").text = "0.05"
    ET.SubElement(clip, "far").text = "60"
    noise = ET.SubElement(cam, "noise")
    ET.SubElement(noise, "type").text = "gaussian"
    ET.SubElement(noise, "mean").text = "0"
    ET.SubElement(noise, "stddev").text = str(NOISE_STDDEV)

    ET.indent(tree)
    if os.path.dirname(urdf_out):
        os.makedirs(os.path.dirname(urdf_out), exist_ok=True)
    tree.write(urdf_out, xml_declaration=True, encoding="utf-8")
    return urdf_out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("urdf_in")
    ap.add_argument("urdf_out")
    ap.add_argument("--x", type=float, default=CAMERA_X)
    ap.add_argument("--y", type=float, default=CAMERA_Y)
    ap.add_argument("--z", type=float, default=CAMERA_Z)
    ap.add_argument("--pitch", type=float, default=CAMERA_PITCH, help="radians, + = looking down")
    a = ap.parse_args()
    try:
        add_camera(a.urdf_in, a.urdf_out, a.x, a.y, a.z, a.pitch)
    except (ValueError, OSError, ET.ParseError) as e:
        sys.exit(f"ERROR: {e}")
    print(f"wrote {a.urdf_out} (camera at x={a.x} y={a.y} z={a.z} pitch={a.pitch}: PLACEHOLDER unless measured)")


if __name__ == "__main__":
    main()
