from pathlib import Path
from ament_index_python.packages import get_package_share_directory
from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument, OpaqueFunction
from launch.substitutions import LaunchConfiguration
from launch_ros.actions import Node


def start(context):
    sim = LaunchConfiguration("use_sim").perform(context).lower() == "true"
    config = Path(get_package_share_directory("olympus_autonomy"))/"config"/"avoid.yaml"
    return [Node(package="olympus_autonomy", executable="obstacle_avoider",output="screen",
                 parameters=[str(config),{"use_sim_time":sim}],
                 remappings=[("/cmd_vel_out","/diff_drive_controller/cmd_vel" if sim else "/cmd_vel")])]


def generate_launch_description():
    return LaunchDescription([DeclareLaunchArgument("use_sim",default_value="true",
                              choices=["true","false"]),OpaqueFunction(function=start)])
