export async function onRequestGet(context) {
  try {
    const result = await context.env.DB
      .prepare("SELECT 1 AS connected")
      .first();

    return Response.json({
      success: true,
      message: "TheWeekend FC SCOUT database connected successfully.",
      database: result.connected === 1 ? "connected" : "error"
    });
  } catch (error) {
    return Response.json({
      success: false,
      message: "Database connection failed."
    }, { status: 500 });
  }
}
