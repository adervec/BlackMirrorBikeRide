# Overlaps

Places where this app and another app, or the hub, hold the same data, do the same job, or could
feed each other (house standard 27). Written down, not acted on: building one is the maker's call,
after a plan. The hub's register is `../CoworkSyncHub/OVERLAPS.md`.

Reviewed: 2026-12-25

- [done] BlackMirrorBikeRide + AI runner: the rider's weight is on the scale and typed here -> read `shared-body.json` (never written here)
- [done] BlackMirrorBikeRide + AI runner: outdoor rides belong in the week shown here -> read `shared-activities.json` and count them beside the indoor ones (never written here)
- [planned] BlackMirrorBikeRide + AI runner: rides done here also reach Strava, and several can fall in one Strava activity -> match them against `shared-activities.json`
- [planned] BlackMirrorBikeRide + GymTracker: a spoken coach with a choice of voices -> one shared piece on the hub, if the maker agrees
- [idea] BlackMirrorBikeRide + Run315: both import and build GPX routes; rides never reach Run315's fitness and fatigue model -> share routes, and rides through shared-activities
- [idea] BlackMirrorBikeRide + GymTracker: GymTracker keeps tape measurements that the avatar here could wear -> a shared file GymTracker owns
- [idea] BlackMirrorBikeRide + GymTracker: both could read the same heart rate strap over Bluetooth -> one shared reader in the hub
