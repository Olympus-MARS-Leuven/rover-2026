"""One command: Gazebo with ERC landmarks + the Olympus rover WITH A CAMERA + the bridge
+ Irina's follow_marker (drives the rover to the target marker).

Based on Tanya's rover_sim.launch.py (same rover, same paths, same steering node);
her files are not changed. Added: camera (sim_tools/add_camera.py, PLACEHOLDER
position), landmark world, camera + clock bridge, follow_marker.

Lives in the repo next to Tanya's files: rover-2026/drive/sim/marker_sim.launch.py
Her rover model is still read from where her make_rover_sim_urdf.py writes it:
~/olympus_ws/sim_models/rover_sim/urdf/rover_sim.urdf

Run (from the rover-2026 folder):
       export ROS_DOMAIN_ID=7          # NOT 42 when the real Robotone may be on
       ros2 launch drive/sim/marker_sim.launch.py
Stop:  Ctrl-C

Optional:
  target_id:=52              which marker to drive to (-1 = nearest of any ID)
  stop_at:=1.0               m, stop distance
  follow:=false              everything except follow_marker (run it by hand)
  gui:=false                 no Gazebo window (lighter in a VM; watch with rqt_image_view)
  cmd_topic:=/model/rover/cmd_vel   where /cmd_vel_goal goes (later: Sajed's avoider)
  x:=0 y:=0 yaw:=0           rover start pose (yaw in rad, + = left)
  cam_x:=0.25 cam_z:=0.40 cam_pitch:=0.0   PLACEHOLDER camera mounting (m, rad, + = down)
  world:=/path/other.sdf     urdf:=/path/rover_sim.urdf
"""
import json
import os
import sys

from launch import LaunchDescription
from launch.actions import (DeclareLaunchArgument, ExecuteProcess, IncludeLaunchDescription,
                            LogInfo, OpaqueFunction, SetEnvironmentVariable, TimerAction)
from launch.launch_description_sources import PythonLaunchDescriptionSource
from launch.substitutions import LaunchConfiguration, PathJoinSubstitution
from launch_ros.actions import Node
from launch_ros.substitutions import FindPackageShare

SIM = os.path.dirname(os.path.abspath(__file__))          # rover-2026/drive/sim
# Tanya's generated rover model: same place as in her rover_sim.launch.py
MODELS = os.path.join(os.path.expanduser("~"), "olympus_ws", "sim_models")
DEFAULT_URDF = os.path.join(MODELS, "rover_sim", "urdf", "rover_sim.urdf")
STEER_JSON = os.path.join(os.path.dirname(DEFAULT_URDF), "rover_steer.json")
STEER_NODE = os.path.join(SIM, "steer_node.py")                  # Tanya's, next to this file
# new for the marker test, all in drive/sim
LANDMARKS = os.path.join(SIM, "models")                          # erc_landmark_51, _52
DEFAULT_WORLD = os.path.join(SIM, "worlds", "erc_landmarks.sdf")
FOLLOW_NODE = os.path.join(SIM, "marker", "follow_marker.py")
CAMERA_URDF = os.path.join("/tmp", "rover_sim_camera.urdf")     # regenerated at every launch

sys.path.insert(0, SIM)
from add_camera import add_camera  # noqa: E402


def launch_setup(context):
    arg = lambda name: LaunchConfiguration(name).perform(context)
    actions = []

    if os.environ.get("ROS_DOMAIN_ID", "0") == "42":
        actions.append(LogInfo(msg="WARNING: ROS_DOMAIN_ID=42 is the real robot's domain. If Robotone is "
                                   "powered, these commands can move it. Use e.g. export ROS_DOMAIN_ID=7"))

    if not os.path.exists(arg("urdf")):
        raise RuntimeError(f"rover model not found: {arg('urdf')}. Run Tanya's "
                           "drive/sim/make_rover_sim_urdf.py first (it writes it there).")

    # which landmark models Gazebo will load (drive/sim/models is searched first)
    for lm in ("erc_landmark_51", "erc_landmark_52"):
        sdf = os.path.join(LANDMARKS, lm, "model.sdf")
        if not os.path.exists(sdf):
            actions.append(LogInfo(msg=f"WARNING: {sdf} missing. Run: python3 {SIM}/make_landmarks.py"))
        elif '<visual name="black' not in open(sdf).read():
            actions.append(LogInfo(msg=f"WARNING: {sdf} is the OLD picture version (white boxes in a VM). "
                                       f"Run: python3 {SIM}/make_landmarks.py"))
        else:
            actions.append(LogInfo(msg=f"landmark model OK (marker made of blocks): {sdf}"))

    # camera added to a COPY of Tanya's URDF (position is a PLACEHOLDER until measured)
    urdf = add_camera(arg("urdf"), CAMERA_URDF, x=float(arg("cam_x")), y=float(arg("cam_y")),
                      z=float(arg("cam_z")), pitch=float(arg("cam_pitch")))
    actions.append(LogInfo(msg=f"camera added at x={arg('cam_x')} y={arg('cam_y')} z={arg('cam_z')} "
                               f"pitch={arg('cam_pitch')} (PLACEHOLDER) -> {urdf}"))

    # steering only if Tanya built the URDF with --steer (same as her launch file)
    steer_args, steer_actions = [], []
    if os.path.exists(STEER_JSON):
        for w in json.load(open(STEER_JSON))["wheels"]:
            steer_args.append(f"/model/rover/steer/{w['steer_joint']}@std_msgs/msg/Float64]gz.msgs.Double")
        steer_actions = [ExecuteProcess(cmd=["python3", STEER_NODE, STEER_JSON], output="screen")]

    gazebo = IncludeLaunchDescription(
        PythonLaunchDescriptionSource(
            PathJoinSubstitution([FindPackageShare("ros_gz_sim"), "launch", "gz_sim.launch.py"])),
        # -s = server only: no Gazebo window (camera, physics and the bridge still run)
        launch_arguments={"gz_args": f"-r {arg('world')}" +
                          ("" if arg("gui").lower() == "true" else " -s")}.items())

    spawn = Node(
        package="ros_gz_sim", executable="create", output="screen",
        arguments=["-file", urdf, "-name", "rover",
                   "-x", arg("x"), "-y", arg("y"), "-z", arg("z"), "-Y", arg("yaw")])

    bridge = Node(
        package="ros_gz_bridge", executable="parameter_bridge", output="screen",
        name="rover_bridge",
        arguments=["/model/rover/cmd_vel@geometry_msgs/msg/Twist]gz.msgs.Twist",           # Tanya's
                   "/model/rover/odometry@nav_msgs/msg/Odometry[gz.msgs.Odometry",          # Tanya's
                   "/clock@rosgraph_msgs/msg/Clock[gz.msgs.Clock"] + steer_args)            # new
    # the camera has its OWN bridge, so it can be stopped alone to test that
    # follow_marker stops the rover when images stop:  pkill -f camera_bridge
    # (the clock and the drive command keep going through rover_bridge)
    camera_bridge = Node(
        package="ros_gz_bridge", executable="parameter_bridge", output="screen",
        name="camera_bridge",
        arguments=["/camera/image_raw@sensor_msgs/msg/Image[gz.msgs.Image",                 # new
                   "/camera/camera_info@sensor_msgs/msg/CameraInfo[gz.msgs.CameraInfo"])    # new

    actions += [gazebo,
                TimerAction(period=5.0, actions=[spawn]),      # give Gazebo a few seconds to start first
                TimerAction(period=6.0, actions=[bridge, camera_bridge] + steer_actions)]

    if arg("follow").lower() == "true":
        follow = ExecuteProcess(
            cmd=["python3", FOLLOW_NODE, "--ros-args",
                 "-p", "use_sim_time:=true",
                 "-p", f"target_id:={int(arg('target_id'))}",
                 "-p", f"stop_at:={float(arg('stop_at'))}",
                 # Tanya's rover takes plain Twist (Gazebo VelocityControl), not TwistStamped
                 "-p", "stamped:=false",
                 # brief: the approach publishes /cmd_vel_goal for Sajed's obstacle_avoider.
                 # No avoider yet, so it goes straight to the rover: NO OBSTACLE AVOIDANCE.
                 "-r", f"cmd_vel_goal:={arg('cmd_topic')}"],
            output="screen")
        actions.append(TimerAction(period=8.0, actions=[follow]))
    return actions


def generate_launch_description():
    old = os.environ.get("GZ_SIM_RESOURCE_PATH", "")
    return LaunchDescription([
        DeclareLaunchArgument("urdf", default_value=DEFAULT_URDF),
        DeclareLaunchArgument("world", default_value=DEFAULT_WORLD),
        DeclareLaunchArgument("x", default_value="0.0"),
        DeclareLaunchArgument("y", default_value="0.0"),
        DeclareLaunchArgument("z", default_value="0.09"),
        DeclareLaunchArgument("yaw", default_value="0.0"),
        DeclareLaunchArgument("cam_x", default_value="0.25", description="PLACEHOLDER, m forward"),
        DeclareLaunchArgument("cam_y", default_value="0.0", description="PLACEHOLDER, m left"),
        DeclareLaunchArgument("cam_z", default_value="0.40", description="PLACEHOLDER, m up"),
        DeclareLaunchArgument("cam_pitch", default_value="0.0", description="PLACEHOLDER, rad, + = down"),
        DeclareLaunchArgument("follow", default_value="true"),
        DeclareLaunchArgument("gui", default_value="true",
                              description="false = no Gazebo window (lighter; watch with rqt_image_view)"),
        DeclareLaunchArgument("target_id", default_value="51"),
        DeclareLaunchArgument("stop_at", default_value="1.0"),
        DeclareLaunchArgument("cmd_topic", default_value="/model/rover/cmd_vel",
                              description="where /cmd_vel_goal is sent (Tanya's rover for now)"),
        # finds model://erc_landmark_* (drive/sim/models, FIRST so an old copy elsewhere
        # is never used instead) and package://rover_sim/meshes/... (Tanya)
        SetEnvironmentVariable("GZ_SIM_RESOURCE_PATH",
                               LANDMARKS + ":" + MODELS + (":" + old if old else "")),
        OpaqueFunction(function=launch_setup),
    ])
