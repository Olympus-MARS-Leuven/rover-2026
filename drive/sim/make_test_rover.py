#!/usr/bin/env python3
"""Simple STAND-IN rover for testing marker_sim.launch.py without Tanya's CAD model.

Tanya's make_rover_sim_urdf.py needs the Onshape CAD export of the rover, which is
not in the repo. This writes a plain box rover that is driven EXACTLY like hers
(her "kinematic" mode, copied from make_rover_sim_urdf.py):
    root link base_footprint (x forward, on the ground, middle of the wheels)
    Gazebo VelocityControl     on /model/rover/cmd_vel   (Twist)
    Gazebo OdometryPublisher   on /model/rover/odometry
So the camera, the bridge and follow_marker are tested the same way.
Only the look, size and mass are simplified (PLACEHOLDER numbers below).
Use Tanya's real model as soon as you have it.

Usage:
    python3 drive/sim/make_test_rover.py
    ros2 launch drive/sim/marker_sim.launch.py urdf:=$HOME/olympus_ws/sim_models/test_rover/test_rover.urdf
"""
import argparse
import os
import xml.etree.ElementTree as ET

DEFAULT_OUT = os.path.join(os.path.expanduser("~"), "olympus_ws", "sim_models", "test_rover",
                           "test_rover.urdf")

# PLACEHOLDER sizes (m, kg): roughly a small 4-wheel rover
BODY_L, BODY_W, BODY_H = 0.60, 0.40, 0.15
WHEEL_R, WHEEL_W = 0.09, 0.06
MASS = 8.0


def box_inertia(m, x, y, z):
    return dict(ixx=m * (y * y + z * z) / 12, iyy=m * (x * x + z * z) / 12, izz=m * (x * x + y * y) / 12)


def make_test_rover(out):
    robot = ET.Element("robot", name="rover")
    ET.SubElement(robot, "link", name="base_footprint")          # root, on the ground

    body_z = WHEEL_R + 0.03                                       # body centre above the ground
    base = ET.SubElement(robot, "link", name="base_link")
    inert = ET.SubElement(base, "inertial")
    ET.SubElement(inert, "origin", xyz="0 0 0", rpy="0 0 0")
    ET.SubElement(inert, "mass", value=str(MASS))
    ET.SubElement(inert, "inertia", ixy="0", ixz="0", iyz="0",
                  **{k: f"{v:.5f}" for k, v in box_inertia(MASS, BODY_L, BODY_W, BODY_H).items()})
    vis = ET.SubElement(base, "visual")
    ET.SubElement(vis, "origin", xyz="0 0 0", rpy="0 0 0")
    ET.SubElement(ET.SubElement(vis, "geometry"), "box", size=f"{BODY_L} {BODY_W} {BODY_H}")
    mat = ET.SubElement(vis, "material", name="grey")
    ET.SubElement(mat, "color", rgba="0.5 0.5 0.55 1")
    # one collision block from the ground up, low friction: VelocityControl moves
    # the whole rover (like Tanya's kinematic mode), the wheels are only for show
    col = ET.SubElement(base, "collision")
    col_h = body_z + BODY_H / 2
    ET.SubElement(col, "origin", xyz=f"0 0 {col_h / 2 - body_z:.4f}", rpy="0 0 0")
    ET.SubElement(ET.SubElement(col, "geometry"), "box", size=f"{BODY_L} {BODY_W} {col_h:.4f}")

    j = ET.SubElement(robot, "joint", name="base_joint", type="fixed")
    ET.SubElement(j, "origin", xyz=f"0 0 {body_z:.4f}", rpy="0 0 0")
    ET.SubElement(j, "parent", link="base_footprint")
    ET.SubElement(j, "child", link="base_link")

    # 4 wheels, visual only
    for name, x, y in (("front_left", 1, 1), ("front_right", 1, -1), ("rear_left", -1, 1), ("rear_right", -1, -1)):
        w = ET.SubElement(robot, "link", name=f"{name}_wheel")
        wi = ET.SubElement(w, "inertial")
        ET.SubElement(wi, "mass", value="0.3")
        ET.SubElement(wi, "inertia", ixx="0.001", iyy="0.001", izz="0.001", ixy="0", ixz="0", iyz="0")
        wv = ET.SubElement(w, "visual")
        ET.SubElement(wv, "origin", xyz="0 0 0", rpy="1.5708 0 0")
        ET.SubElement(ET.SubElement(wv, "geometry"), "cylinder", radius=str(WHEEL_R), length=str(WHEEL_W))
        wm = ET.SubElement(wv, "material", name="black")
        ET.SubElement(wm, "color", rgba="0.1 0.1 0.1 1")
        wj = ET.SubElement(robot, "joint", name=f"{name}_wheel_joint", type="fixed")
        ET.SubElement(wj, "origin", rpy="0 0 0",
                      xyz=f"{x * (BODY_L / 2 - WHEEL_R):.4f} {y * (BODY_W / 2 + WHEEL_W / 2):.4f} {WHEEL_R - body_z:.4f}")
        ET.SubElement(wj, "parent", link="base_link")
        ET.SubElement(wj, "child", link=f"{name}_wheel")

    g = ET.SubElement(robot, "gazebo", reference="base_link")
    ET.SubElement(g, "mu1").text = "0.01"
    ET.SubElement(g, "mu2").text = "0.01"

    # drive: same as Tanya's make_rover_sim_urdf.py (--drive kinematic, her default)
    gz = ET.SubElement(robot, "gazebo")
    vc = ET.SubElement(gz, "plugin", filename="gz-sim-velocity-control-system",
                       name="gz::sim::systems::VelocityControl")
    ET.SubElement(vc, "topic").text = "/model/rover/cmd_vel"
    op = ET.SubElement(gz, "plugin", filename="gz-sim-odometry-publisher-system",
                       name="gz::sim::systems::OdometryPublisher")
    ET.SubElement(op, "odom_frame").text = "odom"
    ET.SubElement(op, "robot_base_frame").text = "base_footprint"
    ET.SubElement(op, "odom_publish_frequency").text = "50"
    ET.SubElement(op, "dimensions").text = "2"
    ET.SubElement(op, "odom_topic").text = "/model/rover/odometry"

    tree = ET.ElementTree(robot)
    ET.indent(tree)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    tree.write(out, xml_declaration=True, encoding="utf-8")
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=DEFAULT_OUT)
    out = make_test_rover(ap.parse_args().out)
    print(f"wrote {out}  (STAND-IN rover, not Tanya's model)")
    print(f"run:  ros2 launch drive/sim/marker_sim.launch.py urdf:={out}")


if __name__ == "__main__":
    main()
