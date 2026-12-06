/**
 * The battle (a video game's rules): columns of enemy vehicles enter at the area's entries at a set interval and drive
 * the roads (src/rules/roadGraph.ts) to the position the player holds; each vehicle inside the position wears its hold
 * down, and at zero the position falls and the battle is lost. A column mixes vehicle types, some of them
 * anti-aircraft (src/rules/air.ts). The player has assets: each ordered by a press and a drag (src/rules/pattern.ts),
 * its hits landing after its time to impact, scattered, each burst taking hit points from the vehicles near it; then
 * it rearms. An aircraft asset flies its strike on a pass the anti-aircraft can reach; shot down, it is gone for the
 * mission. Every number comes from the balance table (src/balance.json). Pure and seeded; stepped at the clock's
 * fixed STEP.
 *
 * The rules themselves live in their own files, one subject each (src/rules/spec.ts, state.ts, vehicles.ts,
 * refusal.ts, shop.ts, order.ts, step.ts, forecast.ts); this file re-exports them so every importer still finds them
 * here (until they import those files themselves).
 *
 * @module
 */
export { heaviestShellM, lookBalance, positionsOf } from './spec';
export type { AssetSpec, Balance, Position, VehicleType, WavesSpec, WeaponSpec } from './spec';
export { cloneBattle, newBattle, routesOf, waveMix } from './state';
export type { Battle, Fall, Vehicle } from './state';
export { aheadIn, driveSpeed, isPickable, numberOf, placeIn, seenIn, speedOf, typeOf, vehiclePlace, vehiclesIn } from './vehicles';
export { guidedTarget, isDown, isLost, isReady, pickedTargets, picksOf, refusalOf, refusingVehicle } from './refusal';
export type { Refusal } from './refusal';
export { buy, canBuy, modelOf, shopOf, standsTaken } from './shop';
export { approachOf, dropPreview, HOVER_REACH, hoverOf, orderStrike } from './order';
export { step } from './step';
export { forecastFlights, forecastFriendly, forecastPass } from './forecast';
export type { PassForecast } from './forecast';
