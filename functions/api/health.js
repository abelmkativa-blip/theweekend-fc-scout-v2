export async function onRequestGet(context) {
  try {
    const result = await context.env.DB
      .prepare("SELECT 1 AS connected")
      .first();

    if (result?.connected !== 1) {
      return Response.json({
        success: false,
        message: "Database connection check did not succeed.",
        database: "disconnected"
      }, { status: 503 });
    }

    return Response.json({
      success: true,
      message: "TheWeekend FC SCOUT database connected successfully.",
      database: "connected"
    });
  } catch (error) {
    return Response.json({
      success: false,
      message: "Database connection failed.",
      database: "disconnected"
    }, { status: 500 });
  }
}
