import type { Response } from "express";

export const sendSuccess = <T>(
  res: Response,
  data: T,
  message = "OK",
  statusCode = 200,
) => {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
};

export const sendNotImplemented = (res: Response, feature: string) => {
  return res.status(501).json({
    success: false,
    message: `${feature} is not implemented yet`,
    data: null,
  });
};
