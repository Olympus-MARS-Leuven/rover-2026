"""Plan view of a level, centre-mounted lidar and a rectangular skid-steer rover."""
from math import cos, sin, pi, inf, hypot
from .controller import Controller, Settings, scan_points

# Change these values and run again. All dimensions below are in metres.
ROVER_HEIGHT = 0.40
LIDAR_OFFSET_FROM_ROOF = 0.00
BOX_HEIGHT = 0.55
# Each box is (minimum x, maximum x, minimum y, maximum y, height).
BOXES = [(1.20, 1.65, -0.50, 0.12, BOX_HEIGHT)]


def ray_distance(x, y, dx, dy, box):
    near, far = 0.0, 12.0
    for origin, direction, low, high in ((x, dx, box[0], box[1]),
                                         (y, dy, box[2], box[3])):
        if abs(direction) < 1e-10:
            if origin < low or origin > high:
                return inf
        else:
            a, b = (low-origin)/direction, (high-origin)/direction
            near, far = max(near, min(a,b)), min(far, max(a,b))
        if far < near:
            return inf
    return near


def touches(x, y, yaw, box, p):
    # Separating-axis test between the rotated rover rectangle and the box.
    c, s = cos(yaw), sin(yaw)
    hx, hy = (box[1]-box[0])/2, (box[3]-box[2])/2
    dx, dy = x-(box[0]+hx), y-(box[2]+hy)
    for a,b in ((1,0),(0,1),(c,s),(-s,c)):
        rover = p.robot_half_length*abs(a*c+b*s) + p.robot_half_width*abs(-a*s+b*c)
        if abs(dx*a+dy*b) > rover + hx*abs(a) + hy*abs(b):
            return False
    return True


def simulate(height, boxes, verbose=True):
    p = Settings(explore=True)
    controller = Controller(p)
    x = y = yaw = 0.0
    path = [(x,y)]
    last = None
    scan = stamp = None
    for tick in range(1600):
        now = tick/20
        if tick % 2 == 0:  # 10 Hz lidar, 20 Hz decisions
            ranges = []
            for i in range(360):
                angle = yaw - pi + i*pi/180
                r = min((ray_distance(x,y,cos(angle),sin(angle),box)
                         for box in boxes if height <= box[4]), default=inf)
                ranges.append(r)
            scan = scan_points(ranges,-pi,pi/180,.20,12,(0,0,1,0,0,1),p.min_valid_fraction)
            stamp = now
        v,w = controller.tick(now,scan,stamp)
        if verbose and last != controller.state:
            print(f"{now:5.2f}s  {controller.state:6}  x={x:.2f}  y={y:.2f}  v={v:.2f}  turn={w:.2f}")
        last = controller.state
        yaw += w/20
        x += v*cos(yaw)/20
        y += v*sin(yaw)/20
        path.append((x,y))
        if any(touches(x,y,yaw,box,p) for box in boxes):
            return "COLLISION", path
        if x-p.robot_half_length-p.robot_half_width > max(box[1] for box in boxes)+0.4:
            return "PASSED BOX", path
    return "TIME LIMIT", path


def main():
    result,path = simulate(ROVER_HEIGHT + LIDAR_OFFSET_FROM_ROOF, BOXES)
    print(f"{result} | final position x={path[-1][0]:.2f}, y={path[-1][1]:.2f} metres")


if __name__ == "__main__":
    main()
