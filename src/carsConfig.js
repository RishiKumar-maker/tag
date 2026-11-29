// ADD A CAR: drop the .glb into assets/models/cars/ and add one line below. It then shows up in the Garage,
// in the lobby and in every match on its own (all players need the same deployment to see it).
//
//   id            unique, lowercase, no spaces
//   name          what the Garage shows
//   file          file name inside assets/models/cars/
//   length        how long the car should be in game units (the model is scaled to fit; ~3.4 matches the others)
//   rotationY     (optional) radians, if the model's nose doesn't point along +z (e.g. Math.PI to flip it round)
//   bodyMaterials (optional) material names to tint with the player's colour; default: any material named like "body" or "paint"
//
// Wheels are found by node name (anything containing "wheel", "tyre" or "tire") and will steer and roll.
export const GLB_CARS = [
  // { id: 'taxi', name: 'City Taxi', file: 'taxi.glb', length: 3.4, bodyMaterials: ['Body'] },
]
