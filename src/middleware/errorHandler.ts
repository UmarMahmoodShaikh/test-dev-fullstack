import type { Context, Next } from 'hono'

export const errorHandler = async (c: Context, next: Next) => {
  try {
    await next()
  } catch (err: any) {
    if (!(err instanceof Error)) {
      err = new Error(String(err))
    }

    console.error('Error caught by error handler:', err)
    console.error('Error message:', err.message)
    console.error('Error type:', err.constructor.name)
    console.error('Full error object:', err)

    let status = 500
    let errorCode = 'INTERNAL_SERVER_ERROR'
    let message = err.message || 'Sorry! Something went wrong'

    if (err.message && typeof err.message === 'string') {
      const msg = err.message.toLowerCase()

      if (msg.includes('is required') ||
          msg.includes('must be') ||
          msg.includes('invalid') ||
          msg.includes('missing')) {
        status = 400
        errorCode = 'VALIDATION_ERROR'
      } else if (msg.includes('not authenticated') ||
                 msg.includes('unauthorized')) {
        status = 401
        errorCode = 'UNAUTHORIZED'
      } else if (msg.includes('not allowed') ||
                 msg.includes('forbidden')) {
        status = 403
        errorCode = 'FORBIDDEN'
      } else if (msg.includes('not found')) {
        status = 404
        errorCode = 'NOT_FOUND'
      } else if (msg.includes('invalid json')) {
        status = 400
        errorCode = 'INVALID_JSON'
      }
    }

    if (err.name === 'PrismaClientValidationError' ||
        err.constructor.name === 'PrismaClientValidationError') {
      status = 400
      errorCode = 'PRISMA_VALIDATION_ERROR'
      message = 'Invalid data provided to database'
    }

    if (err.code) {
      switch (err.code) {
        case 'P2002':
          status = 409
          errorCode = 'DUPLICATE_ENTRY'
          message = 'A record with this information already exists'
          break
        case 'P2003':
          status = 400
          errorCode = 'FOREIGN_KEY_CONSTRAINT'
          message = 'Invalid reference - the related record does not exist'
          break
        case 'P2025':
          status = 404
          errorCode = 'NOT_FOUND'
          message = 'Record not found'
          break
      }
    }

    if (err instanceof SyntaxError && err.message.includes('JSON')) {
      status = 400
      errorCode = 'INVALID_JSON'
      message = 'Invalid JSON format in request body'
    }

    try {
      return await c.json({
        success: false,
        message,
        error: errorCode
      }, status)
    } catch (responseError) {
      console.error('Error sending JSON response:', responseError)
      return c.text('Internal Server Error', 500)
    }
  }
}
