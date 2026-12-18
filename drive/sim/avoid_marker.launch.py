"""Combine the computer_vision launch with the obstacle avoider, in simulation only."""
import math
import os
from pathlib import Path
import tempfile
import xml.etree.ElementTree as ET

from ament_index_python.packages import get_package_share_directory
from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument, IncludeLaunchDescription, OpaqueFunction
from launch.launch_description_sources import PythonLaunchDescriptionSource
from launch.substitutions import LaunchConfiguration
from launch_ros.actions import Node


def prepare(context):
    def arg(key):
        return LaunchConfiguration(key).perform(context)

    if os.environ.get("ROS_DOMAIN_ID") != "7":
        raise RuntimeError("Run this isolated simulation with ROS_DOMAIN_ID=7.")
    vision = Path(arg("vision_sim")).expanduser().resolve() / "marker_sim.launch.py"
    if not vision.is_file():
        raise FileNotFoundError(f"Missing {vision}. Set vision_sim to computer_vision's drive/sim.")
    model = ET.parse(Path(arg("rover_urdf")).expanduser())
    robot = model.getroot()
    if robot.find("link[@name='base_footprint']") is None:
        raise ValueError("Expected the wheel-centred base_footprint link.")
    if any("lidar" in s.get("type", "") or "ray" in s.get("type", "")
           for s in robot.iter("sensor")):
        raise ValueError("Use the plain rover model to avoid a duplicate lidar.")
    x, y, z, yaw = [float(arg("laser_" + key)) for key in ("x", "y", "z", "yaw")]
    length, width, stop = [float(arg(key)) for key in
                           ("robot_half_length", "robot_half_width", "stop_distance")]
    if not all(map(math.isfinite, (x, y, z, yaw, length, width, stop))) or min(length, width) <= 0:
        raise ValueError("Check mount and footprint dimensions.")
    if not math.hypot(length, width) + 0.05 < stop < 0.7:
        raise ValueError("Check stop_distance against the swept radius and clear_distance.")
    # Use the same pose for Gazebo and the TF used to transform /scan.
    tag = ET.SubElement(robot, "gazebo", reference="base_footprint")
    tag.append(ET.fromstring(f"""
      <sensor name="avoid_lidar" type="gpu_lidar">
        <pose>{x} {y} {z} 0 0 {yaw}</pose>
        <topic>/scan</topic><gz_frame_id>laser</gz_frame_id>
        <always_on>true</always_on><update_rate>10</update_rate>
        <lidar><scan><horizontal><samples>1600</samples><resolution>1</resolution>
        <min_angle>{-math.pi}</min_angle><max_angle>{math.pi}</max_angle>
        </horizontal></scan><range><min>0.05</min><max>25</max>
        <resolution>0.01</resolution></range></lidar>
      </sensor>"""))
    with tempfile.NamedTemporaryFile(suffix=".urdf", delete=False) as tmp:
        model.write(tmp, encoding="utf-8")
    config = Path(get_package_share_directory("olympus_autonomy")) / "config/avoid.yaml"
    return [
        Node(package="tf2_ros", executable="static_transform_publisher",
             arguments=["--x", str(x), "--y", str(y), "--z", str(z), "--yaw", str(yaw),
                        "--frame-id", "base_footprint", "--child-frame-id", "laser"]),
        Node(package="ros_gz_bridge", executable="parameter_bridge", name="scan_bridge",
             arguments=["/scan@sensor_msgs/msg/LaserScan[gz.msgs.LaserScan"]),
        Node(package="olympus_autonomy", executable="obstacle_avoider", output="screen",
             parameters=[str(config), {"use_sim_time": True, "stamped": False,
                          "base_frame": "base_footprint", "enabled": False, "explore": False,
                          "robot_half_length": length, "robot_half_width": width,
                          "stop_distance": stop}],
             remappings=[("/cmd_vel_out", "/model/rover/cmd_vel")]),
        IncludeLaunchDescription(PythonLaunchDescriptionSource(str(vision)),
            launch_arguments={"urdf": tmp.name, "cmd_topic": "/cmd_vel_goal",
                              "target_id": arg("target_id"), "gui": arg("gui")}.items()),
    ]


def generate_launch_description():
    defaults = {"vision_sim": str(Path(__file__).resolve().parent),
                "laser_x": "0.0", "laser_y": "0.0", "laser_z": "0.40", "laser_yaw": "0.0",
                "target_id": "51", "gui": "true", "stop_distance": "0.55"}
    required = ["rover_urdf", "robot_half_length", "robot_half_width"]
    return LaunchDescription([DeclareLaunchArgument(k) for k in required] +
                             [DeclareLaunchArgument(k, default_value=v) for k, v in defaults.items()] +
                             [OpaqueFunction(function=prepare)])
