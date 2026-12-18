from pathlib import Path
from ament_index_python.packages import get_package_share_directory
from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument, OpaqueFunction
from launch.substitutions import LaunchConfiguration
from launch_ros.actions import Node


def start(context):
    sim = LaunchConfiguration("use_sim").perform(context).lower() == "true"
    explore = LaunchConfiguration("explore").perform(context).lower() == "true"
    stamped = LaunchConfiguration("stamped").perform(context).lower() == "true"
    topic = LaunchConfiguration("output_topic").perform(context)
    if not topic:
        topic = "/diff_drive_controller/cmd_vel" if sim else "/autonomy/cmd_vel"
    config = Path(get_package_share_directory("olympus_autonomy"))/"config"/"avoid.yaml"
    return [Node(package="olympus_autonomy", executable="obstacle_avoider",output="screen",
                 parameters=[str(config),{"use_sim_time":sim, "explore":explore, "stamped":stamped}],
                 remappings=[("/cmd_vel_out",topic)])]


def generate_launch_description():
    return LaunchDescription([
        DeclareLaunchArgument("use_sim", default_value="true", choices=["true","false"]),
        DeclareLaunchArgument("explore", default_value="false", choices=["true","false"]),
        DeclareLaunchArgument("stamped", default_value="true", choices=["true","false"]),
        DeclareLaunchArgument("output_topic", default_value=""),
        OpaqueFunction(function=start)])
