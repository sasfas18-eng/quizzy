# The lantern of the timer's view by itself: where it stands in front, nothing of the growing tree may cover it.
import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from scene import *
fresh(2048, 1152, 24); light('day', 0); lantern((1.95, -.95, .06), False, 1.25); front(); shot(os.environ.get('BAKE_RAW', HERE + '/raw') + '/lantern.png')
