
export async function onRequestGet(context) {
  try {
    const result = await context.env.DB.prepare(`
      SELECT
        id,
        fc_scout_id,
        full_name,
        nationality,
        position
      FROM players
    `).all();

    return Response.json({
      success: true,
      count: result.results.length,
      players: result.results
    });

  } catch (error) {
    return Response.json({
      success: false,
      message: "Unable to retrieve registered players."
    }, { status: 500 });
  }
}

export async function onRequestPost(context) {
  try {
    const body = await context.request.json();

    const fullName = String(body.full_name || "").trim();
    const nationality = String(body.nationality || "").trim();
    const position = String(body.position || "").trim();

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

    const id = crypto.randomUUID();
    const fcScoutId = "FCS-" + crypto.randomUUID()
      .replaceAll("-", "").toUpperCase();

    await context.env.DB.prepare(`
      INSERT INTO players
      (id, fc_scout_id, full_name, nationality, position)
      VALUES (?, ?, ?, ?, ?)
    `).bind(
      id,
      fcScoutId,
      fullName,
      nationality || null,
      position || null
    ).run();

    return Response.json({
      success: true,
      message: "Player registered successfully.",
      player: {
        id,
        fc_scout_id: fcScoutId,
        full_name: fullName,
        nationality,
        position
      }
    }, { status: 201 });

  } catch (error) {
    return Response.json({
      success: false,
      message: "Player registration failed."
    }, { status: 500 });
  }
}
