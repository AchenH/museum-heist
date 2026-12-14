/** Shared gameplay constants (used by main loop and renderer overlays). */
export const GUARD_FOV = Math.PI / 3;
export const GUARD_SIGHT_RANGE = 210;
export const GUARD_CALL_ALERT_RANGE = 360;
export const GUARD_CHASE_SPEED = 158;
export const GUARD_INVESTIGATE_SPEED = 94;
export const GUARD_CALL_TIME = 0.85;
export const GUARD_LOSE_SIGHT = 2.4;
export const GUARD_SEARCH_WAIT = 2.6;
export const GUARD_CATCH_DIST = 23;
export const GUARD_CARRY_SPEED = 112;
export const GUARD_POST_TIME = 4.5;
export const GUARD_PICKUP_DIST = 34;

/** 0..1 notice meter. Guards only call/chase at 1.0; below 0.3 they ignore a glimpse. */
export const GUARD_NOTICE_THRESHOLD = 1.0;
export const GUARD_SUSPICIOUS_THRESHOLD = 0.3;
export const GUARD_NOTICE_RATE_FAR = 1.15;
export const GUARD_NOTICE_RATE_NEAR = 2.6;
export const GUARD_NOTICE_DECAY = 0.55;

export const GUARD_ALARM_RATE = 8;
export const CAMERA_ALARM_RATE = 9;
export const LASER_HIT_ALARM = 15;
/** continuous seconds a camera must see the player before it starts raising alarm */
export const CAMERA_NOTICE_TIME = 0.45;
export const CAMERA_CALL_TIME = 0.9;
export const CAMERA_CALL_INTERVAL = 2.5;
export const LASER_HIT_COOLDOWN = 2.0;
export const ALARM_DECAY = 2.0;
export const ALARM_MAX = 100;
