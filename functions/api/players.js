
export async function onRequestGet(context) {
  try {
    const result = await context.env.DB.prepare(`
      SELECT
        id,
        fc_scout_id,
        registration_number,
        full_name,
        nationality,
        position
      FROM players
    `).all();
    if (!Array.isArray(result.results)) {
      throw new Error("The player query returned an invalid result.");
    }
    const players = result.results;

    return Response.json({
      success: true,
      count: players.length,
      players
    });
  } catch (error) {
    return Response.json({
      success: false,
      message: "Unable to retrieve registered players."
    }, { status: 500 });
  }
}

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch (error) {
    return Response.json({
      success: false,
      message: "A valid JSON registration is required."
    }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({
      success: false,
      message: "A valid player registration is required."
    }, { status: 400 });
  }

  const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
  const nationality = typeof body.nationality === "string" ? body.nationality.trim() : "";
  const position = typeof body.position === "string" ? body.position.trim() : "";

  if (!fullName || fullName.length > 120) {
    return Response.json({
      success: false,
      message: "A valid full name is required."
    }, { status: 400 });
  }

  if (nationality.length > 80 || position.length > 50) {
    return Response.json({
      success: false,
      message: "Nationality or position is too long."
    }, { status: 400 });
  }

  try {
    const id = crypto.randomUUID();
    const fcScoutId = "FCS-" + crypto.randomUUID()
      .replaceAll("-", "").toUpperCase();
    const results = await context.env.DB.batch([
      context.env.DB.prepare(`
        INSERT INTO players
        (id, fc_scout_id, full_name, nationality, position)
        VALUES (?, ?, ?, ?, ?)
      `).bind(
        id,
        fcScoutId,
        fullName,
        nationality || null,
        position || null
      ),
      context.env.DB.prepare(`
        SELECT id, fc_scout_id, registration_number, full_name, nationality, position
        FROM players
        WHERE id = ?
      `).bind(id)
    ]);
    const player = results[1]?.results?.[0];

    if (!player?.registration_number) {
      throw new Error("The registration number trigger did not assign a number.");
    }

    return Response.json({
      success: true,
      message: "Player registered successfully.",
      player
    }, { status: 201 });
  } catch (error) {
    return Response.json({
      success: false,
      message: "Player registration failed."
    }, { status: 500 });
  }
}
