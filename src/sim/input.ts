/** Driver intent for one physics tick. Steering is positive to the right. */
export interface DriveInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  /** Analog devices already shape their steering, so it is only lightly filtered. */
  analog: boolean;
}
export const neutralInput = (): DriveInput => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, analog: false });
