class ApiError extends Error {
  constructor(status, error, message) {
    super(message);
    this.status = status;
    this.error = error;
  }
}

function sendError(res, error) {
  res.status(error.status).json({ error: error.error, message: error.message });
}

// Known errors keep their status. Anything else is logged and hidden from the client.
function handleError(res, error, operation) {
  if (error instanceof ApiError) {
    return sendError(res, error);
  }
  console.error(`${operation} failed:`, error.message);
  return sendError(res, new ApiError(500, "INTERNAL_SERVER_ERROR", `Unable to ${operation}.`));
}

module.exports = { ApiError, sendError, handleError };
