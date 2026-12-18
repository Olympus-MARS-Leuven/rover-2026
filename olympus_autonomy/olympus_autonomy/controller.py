"""Shared obstacle controller. Coordinates are in metres in base_link."""
import math
from dataclasses import dataclass


@dataclass
class Settings:
    cruise_speed: float = 0.15
    max_linear: float = 0.25
    max_angular: float = 0.8
    turn_speed: float = 0.5
    stop_distance: float = 0.45
    slow_distance: float = 0.90
    clear_distance: float = 0.70
    robot_half_width: float = 0.16
    robot_half_length: float = 0.20
    margin: float = 0.05
    scan_timeout: float = 0.5
    goal_timeout: float = 0.5
    stop_pause: float = 0.5
    max_turn_time: float = 10.0
    kp: float = 0.32
    ki: float = 0.01
    kd: float = 0.04
    integral_limit: float = 0.5
    pid_reference: float = 0.35
    min_valid_fraction: float = 0.8
    side_view: float = 1.5
    explore: bool = False

    def __post_init__(self):
        if any(not math.isfinite(v) or v < 0 for v in vars(self).values()):
            raise ValueError("Settings must be finite and nonnegative.")
        radius = math.hypot(self.robot_half_length, self.robot_half_width) + self.margin
        if not (radius < self.stop_distance < self.clear_distance < self.slow_distance):
            raise ValueError("Require swept radius < stop < clear < slow (metres).")
        if not (0 <= self.pid_reference < self.stop_distance and 0 < self.min_valid_fraction <= 1):
            raise ValueError("Check PID reference and minimum valid fraction.")
        if min(self.robot_half_length, self.robot_half_width, self.scan_timeout,
               self.goal_timeout, self.max_turn_time, self.side_view) <= 0:
            raise ValueError("Footprint, timeouts and side view must be positive.")


def scan_points(ranges, start, step, low, high, transform, min_fraction):
    """transform = (offset x,y, projected unit x axis x,y, unit y axis x,y)."""
    if not ranges or not all(map(math.isfinite, (start, step, low, high, *transform))):
        return None
    if step == 0 or not 0 <= low < high:
        return None
    tx, ty, xx, xy, yx, yy = transform
    points = []
    valid = 0
    for i, r in enumerate(ranges):
        if r == math.inf:
            valid += 1
        elif math.isfinite(r) and low <= r <= high:
            valid += 1
            a = start + i * step
            x, y = r * math.cos(a), r * math.sin(a)
            points.append((tx + xx*x + yx*y, ty + xy*x + yy*y))
    return points if valid >= len(ranges) * min_fraction else None


class Controller:
    def __init__(self, settings):
        self.p = settings
        self.reset()

    def reset(self):
        self.state = "IDLE"
        self.sign = 1
        self.started = self.last_tick = None
        self.reset_pid()

    def reset_pid(self):
        self.error = None
        self.integral = 0.0

    def output(self, state, v=0.0, w=0.0):
        self.state = state
        if state != "SLOW":
            self.reset_pid()
        return v, w

    def slow_speed(self, front, requested, dt):
        if dt <= 0:
            return 0.0
        p = self.p
        error = front - p.pid_reference
        derivative = 0.0 if self.error is None else (error - self.error) / dt
        candidate = max(-p.integral_limit, min(p.integral_limit, self.integral + error*dt))
        raw = p.kp*error + p.ki*candidate + p.kd*derivative
        if 0 <= raw <= requested:
            self.integral = candidate
        self.error = error
        return max(0.0, min(requested, raw))

    def tick(self, now, points, stamp, enabled=True, goal=None):
        """goal is optional (forward speed, yaw speed, timestamp)."""
        p = self.p
        dt = 0 if self.last_tick is None else now - self.last_tick
        self.last_tick = now
        if self.state == "STUCK":
            return self.output("STUCK")
        if (not enabled or points is None or stamp is None or dt < 0
                or not 0 <= now - stamp < p.scan_timeout):
            return self.output("IDLE")
        # Exploration is only for a standalone session without a goal source.
        # A stale, future or invalid timestamp must never trigger exploration.
        if goal is None:
            if not p.explore:
                return self.output("IDLE")
        elif not 0 <= now - goal[2] < p.goal_timeout:
            return self.output("IDLE")

        # Already transformed into the rover frame. Preserve the boundary and
        # safety margin so nearby external obstacles still block rotation.
        points = [(x, y) for x, y in points
                  if abs(x) >= p.robot_half_length or abs(y) >= p.robot_half_width]
        width = p.robot_half_width + p.margin
        front = min((x for x,y in points if x > 0 and abs(y) <= width), default=math.inf)
        radius = math.hypot(p.robot_half_length, p.robot_half_width) + p.margin
        can_rotate = all(x*x + y*y > radius*radius for x,y in points)
        v, w = min(p.max_linear, p.cruise_speed), 0.0
        if goal is not None:
            v, w = goal[:2]
            if not math.isfinite(v) or not math.isfinite(w) or v < 0:
                return self.output("IDLE")
            v = min(v, p.max_linear)
            w = max(-p.max_angular, min(p.max_angular, w))
            if v == w == 0:
                return self.output("IDLE")
        if self.state == "STOP":
            if now - self.started < p.stop_pause:
                return 0.0, 0.0
            self.state, self.started = "TURN", now
        if self.state == "TURN":
            # Leave enough lateral room to rotate again after moving forward.
            blocked_exit = any(0 < x < p.clear_distance and abs(y) <= radius + 0.03
                               for x, y in points)
            if blocked_exit or not can_rotate:
                if now - self.started >= p.max_turn_time:
                    return self.output("STUCK")
                spin = self.sign * min(p.turn_speed, p.max_angular) if can_rotate else 0.0
                return self.output("TURN", 0.0, spin)
        guard = any(0 < x <= p.stop_distance and y*y + max(0, x-0.04)**2 <= (radius+0.02)**2
                    for x, y in points)
        if front <= p.stop_distance or guard:
            # Compare free range across 18 five-degree sectors on each side.
            sectors = [[p.side_view]*18 for _ in range(2)]
            for x,y in points:
                if x < 0 or abs(y) < 1e-8:
                    continue
                side = 0 if y > 0 else 1
                index = min(17,int(math.degrees(math.atan2(abs(y),x)) / 5))
                sectors[side][index] = min(sectors[side][index],math.hypot(x,y))
            self.sign = 1 if sum(sectors[0]) >= sum(sectors[1]) else -1
            self.started = now
            return self.output("STOP")
        if w and not can_rotate:
            return self.output("FOLLOW")
        if v > 0 and w and points:
            # Check the oncoming curve using overlapping swept-footprint circles.
            # Accept a straight command instead if the arc is obstructed.
            distance = min(p.slow_distance, math.pi*v/abs(w))
            spacing = distance/12
            for i in range(1,13):
                angle = w*i*spacing/v
                cx,cy = v/w*math.sin(angle), v/w*(1-math.cos(angle))
                if any(math.hypot(x-cx,y-cy) <= radius+spacing/2 for x,y in points):
                    w = 0.0
                    break
        if front < p.slow_distance and v > 0:
            return self.output("SLOW", self.slow_speed(front, v, dt), w)
        return self.output("FOLLOW", v, w)
