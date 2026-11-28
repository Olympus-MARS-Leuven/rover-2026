#Turn the rover towards the nearest ArUco marker and drive up to it.
#Same idea as run_local.py, but the frames come from a ROS 2 topic and the output is a speed command.

#Usage:
#    python3 follow_marker.py

#Listens to:  /camera/image_raw       the frames (from fake_camera.py or a real camera)
#             /camera/camera_info     the focal length of the camera
#Sends:       /cmd_vel                how fast to drive forward and how fast to turn
#             /aruco/image_annotated  the frame with the markers and what the rover is doing


import math
import cv2
import numpy as np
import rclpy
from rclpy.node import Node
from sensor_msgs.msg import Image, CameraInfo
from geometry_msgs.msg import Twist
from aruco_detector import ArucoProcessor

STOP_AT = 1.5      # metres: stop when the marker is this close
FACING = 10        # degrees: only drive forward when the marker is within this angle of the centre


class FollowMarker(Node):
    #this sets up the node
    def __init__(self):
        super().__init__("follow_marker") #makes the ros node called follow_marker
        self.processor = None  # made once we know the camera's focal length
        self.create_subscription(CameraInfo, "camera/camera_info", self.on_camera_info, 10)
        self.create_subscription(Image, "camera/image_raw", self.on_image, 10)
        self.cmd_pub = self.create_publisher(Twist, "cmd_vel", 10) #for speeds
        self.image_pub = self.create_publisher(Image, "aruco/image_annotated", 10)

    def on_camera_info(self, msg): #getting the focal length
        #k is the camera matrix: k[0] = focal length in pixels, k[2] = x of the image centre
        if self.processor is None:
            self.focal, self.center_x = msg.k[0], msg.k[2]
            self.processor = ArucoProcessor("5X5_100", marker_cm=15.0, focal=self.focal)  # ERC markers: 5x5, 15 cm

    def on_image(self, msg):
        if self.processor is None:
            return
        frame = np.frombuffer(msg.data, np.uint8).reshape(msg.height, msg.width, 3)  # ROS image -> OpenCV frame
        detections, annotated = self.processor.process(frame)  # my detector, same call as run_local.py

        forward, turn, status = 0.0, 0.0, "searching"
        if not detections:
            turn = 0.4  # no marker: turn on the spot (to the left) until we see one
        else:
            marker = min(detections, key=lambda d: d.distance_cm)  # go to the nearest one
            distance = marker.distance_cm / 100
            #angle between the middle of the image and the marker: negative = left, positive = right
            angle = math.atan2(marker.center[0] - self.center_x, self.focal)

            if distance <= STOP_AT:
                status = f"arrived at id {marker.marker_id}"
            else:
                turn = -1.5 * angle  # turn towards it, faster the further off-centre it is (ROS: + = left)
                if abs(math.degrees(angle)) < FACING:
                    forward = min(0.5, 0.4 * (distance - STOP_AT)) + 0.1  # drive, slower as we get close
                    status = f"driving to id {marker.marker_id}: {distance:.2f} m"
                else:
                    status = f"turning to id {marker.marker_id}: {math.degrees(angle):+.0f} deg"

        cmd = Twist()
        cmd.linear.x, cmd.angular.z = float(forward), float(turn)
        self.cmd_pub.publish(cmd)

        cv2.putText(annotated, status, (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 200, 255), 2)
        out = Image()
        out.header, out.height, out.width = msg.header, msg.height, msg.width
        out.encoding, out.step, out.data = "bgr8", msg.width * 3, annotated.tobytes()  # OpenCV frame -> ROS image
        self.image_pub.publish(out)


def main():
    rclpy.init()
    node = FollowMarker()
    try:
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    node.cmd_pub.publish(Twist())  # stop the rover when we quit
    rclpy.shutdown()


if __name__ == "__main__":
    main()
