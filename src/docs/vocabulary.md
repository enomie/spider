# Vocabulary

One name per concept. Add a term here before using it in code.

| Term | Meaning | German (UI) | Do not use |
|---|---|---|---|
| creature | any animal built by the kit | Tier | spider as a generic term, robot, entity |
| definition | the data describing a creature | Bauplan | config, blueprint |
| preset | a ready-made definition | Vorlage | template, profile |
| node | a point of the skeleton | Node | joint point, vertex |
| body node | a node of the body chain | Rumpfglied | torso part, body segment |
| leg | chain of segments from mount to foot | Bein | limb |
| segment | part of a leg between two joints | Segment | bone, link |
| joint | rotation point with a range | Gelenk | hinge |
| joint range | allowed angles of a joint | Drehbereich | limit, constraint |
| mount | where a leg is attached to a body node | Ansatz | hip |
| foot | end point of a leg | Fuß | tip, effector |
| foothold | surface point where a foot lands | Trittpunkt | target, contact |
| rest point | preferred foot position relative to the body | Ruhepunkt | home, default position |
| stance | foot is planted | Standphase | grounded |
| swing | foot is moving | Schwungphase | lift, step |
| gait | order and rhythm of swinging | Gangart | pattern, animation |
| grip | ability to hold a surface | Haftung | adhesion, stickiness |
| attached | mode: holding a surface | haftend | grounded |
| airborne | mode: flying or falling | in der Luft | jumping, falling |
| obstacle course | the test world | Hindernisparcours | playground, level |
| rest angle | preferred angle of a joint | Ruhewinkel | default angle |
| heading | horizontal direction of a creature or a leg | Richtung | azimuth, yaw as a noun |
| reach | horizontal distance from mount to rest point | Reichweite | radius |
| stance height | height of the lead body node above the footholds | Standhöhe | ride height |
| pose | node positions of a creature at one time | Haltung | state, snapshot |
| test floor | flat ground for development | Testboden | ground plane |

Verbs: `create`, `update`, `dispose`, `solve`, `validate`, `jump`, `attach`, `detach`.
