"""ROS 2 Jazzy adapter. The controller also runs independently in demo.py."""
from dataclasses import fields
import math
import rclpy
from rclpy.node import Node
from rclpy.time import Time
from rclpy.qos import qos_profile_sensor_data
from rclpy.signals import SignalHandlerOptions
from sensor_msgs.msg import LaserScan
from geometry_msgs.msg import Twist, TwistStamped
from std_msgs.msg import String
from std_srvs.srv import SetBool, Trigger
from tf2_ros import Buffer, TransformListener, TransformException
from .controller import Controller, Settings, scan_points


class Avoider(Node):
    def __init__(self):
        super().__init__("obstacle_avoider")
        def param(name, default):
            return self.declare_parameter(name, default).value
        self.p = Settings(**{f.name:param(f.name,f.default) for f in fields(Settings)})
        self.control = Controller(self.p)
        self.enabled = param("enabled", False)
        self.base = param("base_frame", "base_link")
        self.stamped = param("stamped", True)
        rate = param("rate", 20.0)
        self.tf = Buffer()
        self.listener = TransformListener(self.tf, self)
        typ = TwistStamped if self.stamped else Twist
        self.cmd = self.create_publisher(typ, "/cmd_vel_out", 10)
        self.status = self.create_publisher(String, "/autonomy/state", 10)
        self.create_subscription(LaserScan, "/scan", self.scan_cb, qos_profile_sensor_data)
        self.create_subscription(typ, "/cmd_vel_goal", self.goal_cb, 10)
        self.create_service(SetBool, "~/enable", self.enable_cb)
        self.create_service(Trigger, "~/reset", self.reset_cb)
        self.points = self.scan_time = self.goal = None
        self.last_state = None
        self.last_status = -math.inf
        self.create_timer(1.0/rate,self.tick)

    def seconds(self):
        return self.get_clock().now().nanoseconds / 1e9

    def scan_cb(self, msg):
        stamp = Time.from_msg(msg.header.stamp)
        self.scan_time = stamp.nanoseconds / 1e9
        self.points = None
        try:
            t = self.tf.lookup_transform(self.base,msg.header.frame_id,stamp).transform
        except TransformException:
            return
        q, pos = t.rotation,t.translation
        # First two columns of the rotation matrix, projected onto the ground.
        transform = (pos.x,pos.y,1-2*(q.y*q.y+q.z*q.z),2*(q.x*q.y+q.w*q.z),
                     2*(q.x*q.y-q.w*q.z),1-2*(q.x*q.x+q.z*q.z))
        self.points = scan_points(msg.ranges,msg.angle_min,msg.angle_increment,
                                  msg.range_min,msg.range_max,transform,self.p.min_valid_fraction)

    def goal_cb(self,msg):
        if not self.enabled:
            return
        if self.stamped:
            stamp = Time.from_msg(msg.header.stamp).nanoseconds / 1e9
            if msg.header.frame_id != self.base:
                self.goal = (0.,0.,self.seconds())
                return
            cmd = msg.twist
        else:
            stamp,cmd = self.seconds(),msg
        self.goal = cmd.linear.x,cmd.angular.z,stamp

    def disable(self):
        # Release control after one final stop. Gazebo holds its last velocity.
        if self.enabled:
            self.publish(0., 0.)
        self.enabled = False
        self.goal = None
        if self.control.state != "STUCK":
            self.control.reset()

    def enable_cb(self,req,res):
        if req.data:
            self.enabled = True
        else:
            self.disable()
        res.success,res.message = True, "enabled" if req.data else "disabled"
        return res

    def reset_cb(self,req,res):
        self.disable()
        self.control.reset()
        res.success,res.message = True,"Reset complete. Enable autonomy to resume."
        return res

    def publish(self,v,w):
        msg = TwistStamped() if self.stamped else Twist()
        if self.stamped:
            msg.header.stamp = self.get_clock().now().to_msg()
            msg.header.frame_id = self.base
        twist = msg.twist if self.stamped else msg
        twist.linear.x,twist.angular.z = v,w
        self.cmd.publish(msg)

    def tick(self):
        now = self.seconds()
        v,w = self.control.tick(now,self.points,self.scan_time,self.enabled,self.goal)
        if self.enabled:
            self.publish(v,w)
        state = self.control.state
        # SLOW is the speed-limited submode of the team's FOLLOW state.
        state = "FOLLOW" if state == "SLOW" else state
        changed = state != self.last_state
        if changed:
            log = self.get_logger()
            (log.warning if state == "STUCK" else log.info)(state)
        if changed or now-self.last_status >= 1 or now < self.last_status:
            self.status.publish(String(data="obstacle_avoider/"+state))
            self.last_status,self.last_state = now,state


def main():
    rclpy.init(signal_handler_options=SignalHandlerOptions.NO)
    node = Avoider()
    try:
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    finally:
        if rclpy.ok():
            node.disable()
        node.destroy_node()
        rclpy.try_shutdown()
