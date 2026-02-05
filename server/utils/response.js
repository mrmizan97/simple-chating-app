/**
 * Error response
 */
export const errorResponse = (res, message = null, code = 400) => {
  return res.status(code).json({
    status: false,
    message
  });
};

/**
 * Validation error response
 */
export const validateResponse = (res, data = {}, code = 422) => {
  return res.status(code).json({
    status: false,
    message: 'Validation error.',
    ...data
  });
};

/**
 * Success response
 */
export const successResponse = (res, message = null, data = {}, code = 200) => {
  
  return res.status(code).json({
    status: true,
    message,
    ...data
  });
};
