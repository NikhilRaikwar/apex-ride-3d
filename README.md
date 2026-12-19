# Apex Ride 3D

A Three.js motorcycle game for solo rides and private groups. Explore a mountain road in free ride, take on five computer riders, or create a race or free ride for up to six people. This is a browser prototype with arcade handling.

Choose **Change route** for four ready-to-play roads. **Explore a destination**
finds a nearby connected road from a town or landmark name. Two-town search and
GPX import remain under **More route options**. Searches use external map
providers and may be unavailable or rate-limited.

## Deploy

Suggested GitHub repository name is `apex-ride-3d`. The name can be changed.
Push the contents of this folder to the repository root.

For a hosted game with multiplayer and voice, deploy the Node server as a web
service. A static-only host cannot run the room server. The included
`render.yaml` is a Render Blueprint.

1. Push this folder to GitHub.
2. In Render, create a Blueprint from that repository and review the plan.
3. Deploy and open the provided HTTPS URL. Share that URL and a room code with friends.

The build command is `npm ci && npm run build` and the start command is
`npm start`. The server reads `PORT` from the host. Rooms live in memory on
one instance and reset when it restarts. Voice requires HTTPS or localhost.
Some networks need a TURN relay, configured through the environment variables
described below. The public map demo endpoints are intended for occasional
use; configure your own providers before opening search to a large audience.

### Cloudflare Web Analytics

In Cloudflare **Web Analytics**, select **Add a site** and enter
`apex-ride-3d.onrender.com`. Choose manual JS installation and copy the site token
from **Manage site**. In Render, add the environment variable
`CLOUDFLARE_WEB_ANALYTICS_TOKEN` with that token and save the changes. The
production server adds the beacon automatically when the token is configured.
No domain transfer or Cloudflare proxy is required. Visit the game after Render
restarts, then check the Web Analytics dashboard for incoming data.

The beacon measures page visits and performance. It does not count races or
multiplayer rooms as separate gameplay events.

Docker is also supported.

```sh
docker build -t apex-ride-3d .
docker run --rm -p 5173:5173 apex-ride-3d
```

## License

Project code is available under the [MIT License](LICENSE). Third-party models,
textures, fonts, route data and elevation data retain their respective licenses.
See [asset credits](public/credits.txt) for attribution and notices.

## Start the game

Use Node.js 22.12 or newer and a browser with WebGL 2 and hardware acceleration. The bike is modelled in JavaScript. No Blender installation, API key or paid service is needed for the four built-in routes.

From this folder, run the following commands in a terminal.

```sh
npm ci
npm run dev
```

Open [localhost on port 5173](http://localhost:5173). If dependencies are already installed, skip the first command. Stop the server with Ctrl+C. For a production build, stop the development server and run the following.

```sh
npm run build
npm start
```

The Node server serves the built game, road search and multiplayer together. The default port is 5173. Set PORT to choose another. Run `npm test` to check routes, physics, room behaviour, and signaling.

## Play

Choose a bike colour and a road, then select a mode.

- **Race** takes you from the starting grid to the finish. Uphill grades slow you down. Brake before tight turns and avoid the gravel. Solo best times on built-in roads stay in the browser.
- **Free ride** follows the road at your pace, with passing cars and vans. Steer to pass traffic and use the turn-around control to ride back. The bike also turns around at the route ends.
- **Cup** is a four-round solo championship against five rivals. Choose your first built-in road and race all four in sequence. Finish positions award 10, 7, 5, 3, 2 and 1 points. Riders still racing when you finish are ranked by distance. The cup resets if you leave the ride or reload the page.

Multiplayer races run on the room server at 90 physics steps per second. Each rider uses the same bike physics. Network delay can affect when a control reaches the server.

| Action | Control |
| --- | --- |
| Accelerate and brake | W and S or up and down |
| Steer | A and D or left and right |
| Switch between chase, cockpit and distant chase | C |
| Look back or orbit | Hold Space or drag in chase view |
| Turn around in free ride | U |
| Toggle game sound or room voice | M or V |
| Record and save a clip | R |
| Toggle HUD or fullscreen | H or F |
| Controls, graphics, pause or leave | Esc |

The top-right controls fade while riding. Tap the road or move your mouse to reveal them. On a phone, steer with your left thumb and hold **Gas** with your right. Slide between the arrows to change direction, or between Gas and Brake to change pedals. Choose **Auto throttle** in settings for one-handed acceleration. Hold Brake to override it. Performance graphics are the default on phones. The menu pauses solo rides. Multiplayer continues while controls are open.

On supported phones, enable **Tilt steering** in settings and calibrate while holding the phone in your riding position. Motion access may require HTTPS and a browser permission. Touch arrows remain available.

### Save gameplay

Press R or tap the red record button during a ride. Press again to download early. The recorder stops after 30 seconds or when you open settings, finish, or leave. It records the 3D canvas and game sound if enabled at the start. Voice chat, rider names and HUD overlays stay out of the recording. The browser chooses an available MP4 or WebM encoder. Capture resolution follows the game canvas and speed depends on the device.

## Ride with friends

1. Choose a route and mode, then **Ride with friends**. Enter a name and select **Create room**.
2. Have friends open the **same server address** and enter the five-character code, or use **Copy invite** on a shared host. A localhost invite works only on your own computer. You can test two tabs on one computer.
3. Turn on voice if desired, allow the microphone, then have the host press **Start**. V toggles room voice on the road. Headphones help avoid echo.

For a trusted local network use the computer's LAN address and port if the firewall permits it. For voice, clients need localhost or a secure HTTPS origin. An ordinary HTTP LAN address supports riding but typically cannot request a microphone.

Internet play needs a reachable host. Run the production Node server behind HTTPS, preserving the Host header and forwarding WebSocket upgrades at `/ws`. Rooms live in memory on one process and disappear on restart. A room code is a convenience for friends, not an account or a security boundary. Client-reported positions make this suitable for casual riding. This build has no ranked anti-cheat, persistent accounts or public matchmaking.

Voice uses opt-in peer-to-peer WebRTC. Network information can be exchanged between peers. Some networks require a TURN relay. The server reads STUN_URL (defaults to Google's public STUN service), TURN_URLS (comma-separated), TURN_USERNAME and TURN_CREDENTIAL from the environment. Configured ICE credentials are sent to clients. Use temporary credentials and rate limits before opening a public service. Never publish the development server.

## Roads and scenery

**Change route** lists sections of Manali NH 3, Shimla NH 205, Big Sur CA 1 and Misaka Route 137. Road centre lines come from OpenStreetMap. Manali uses baked Mapzen/AWS elevation tiles at two resolutions. The road corridor is smoothed and carved for riding. Waterfalls, the river channel, tunnel, cave shelter and bridge are designed features. Other routes use generated scenery. Custom road searches sample Copernicus elevation through Open-Meteo when available. The game does not reproduce actual buildings or exact landmark locations. Use it for a ride, never for navigation.

Manali elevation grids can be regenerated with `node scripts/bake-manali-dem.mjs` and `node scripts/bake-manali-dem.mjs --wide`, which require internet access. Weather cycles on a shared wall clock. Press P to save a clean canvas photo.

Under **Find a real road or load a GPX**, try two nearby public places, or enter pairs such as `32.2461, 77.1889` and `32.3164, 77.1563`. Use a continuous stretch of 400 m to 30 km. Search sends place names or coordinates to the server and map providers. The default Photon and OSRM demos can be slow or unavailable and are intended here for occasional local trials. Use your own providers for public use via PHOTON_URL, OSRM_URL and MAP_USER_AGENT.

A GPX file under 5 MB is read locally. The longest usable continuous track segment or route is selected. Complete elevation data is smoothed and grades are limited. Hosting a custom ride shares its name and road shape with the room, so avoid private tracks and identifying filenames.

## Project guide

- `src/main.js` coordinates the menu, inputs, simulation and HUD.
- `src/road.js` contains the spline, handling and rivals. `src/routes.js` stores the four route extracts and GPS conversion. `src/controls.js` handles touch input and toolbar visibility. `src/cup.js` manages championship standings.
- `src/traffic.js` builds moving vehicles and `src/driving.js` handles road warnings.
- `src/race-session.js` runs shared multiplayer race physics. `terrain-profile.mjs` samples elevation.
- `src/world.js`, `bike.js`, `land.js`, `materials.js`, `peaks.js`, `life.js` and `signs.js` create the scene.
- `src/audio.js` synthesises the engine, airflow and ambient sound. `src/recorder.js` saves gameplay.
- `server.mjs` and `src/network.js` run the room protocol and voice signaling. `map.mjs` handles road lookup.
- See [credits](public/credits.txt) for OpenStreetMap, Poly Haven, the animated fox, fonts and Three.js. Keep `public/routes-source.js` synchronized with `src/routes.js` when changing the built-in route data. The sky JPEG is already provided. `scripts/bake-sky.mjs` is optional for rebaking a local HDR file.
