package desktop

import "core:c"
import "core:math"
import sdl "vendor:sdl3"

import px "pixora:src"

@(private)
Sensors :: struct {
	accelerometer, gyroscope: ^sdl.Sensor,
	accel_id, gyro_id: sdl.SensorID,
}

@(private)
sensors_open :: proc(sensors: ^Sensors) -> px.Motion_Permission {
	if !sdl.InitSubSystem(sdl.INIT_SENSOR) { return .Unavailable }

	count: c.int
	ids := sdl.GetSensors(&count)
	defer sdl.free(ids)

	for id in ids[:count] {
		#partial switch sdl.GetSensorTypeForID(id) {
		case .ACCEL:
			if sensors.accelerometer == nil {
				sensors.accelerometer = sdl.OpenSensor(id)
				sensors.accel_id = id
			}
		case .GYRO:
			if sensors.gyroscope == nil {
				sensors.gyroscope = sdl.OpenSensor(id)
				sensors.gyro_id = id
			}
		}
	}

	return .Unavailable if sensors.accelerometer == nil && sensors.gyroscope == nil else .Granted
}

@(private)
sensors_close :: proc(sensors: ^Sensors) {
	if sensors.accelerometer != nil { sdl.CloseSensor(sensors.accelerometer) }

	if sensors.gyroscope != nil { sdl.CloseSensor(sensors.gyroscope) }
}

@(private)
sensor_sample :: proc(sensors: ^Sensors, event: sdl.SensorEvent) -> (px.Motion_Event, bool) {
	data := event.data
	kind: px.Motion_Kind

	if sensors.accelerometer != nil && event.which == sensors.accel_id {
		kind = .Gravity_Acceleration
	} else if sensors.gyroscope != nil && event.which == sensors.gyro_id {
		kind = .Rotation_Rate

		// Match the browser's alpha, beta and gamma order (Z, X, Y).
		data[0], data[1], data[2] = math.to_degrees(data[2]), math.to_degrees(data[0]), math.to_degrees(data[1])
	} else {
		return {}, false
	}

	return {kind, {data[0], data[1], data[2]}}, true
}
