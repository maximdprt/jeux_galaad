#!/bin/sh
# Une seule tâche lourde (Chrome, Blender) à la fois sur la machine.
exec flock /tmp/gravipoulpe.verrou timeout 240 "$@"
