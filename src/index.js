/**
 * Main Application Entry Point
 * 7Reels Multi-Server Hybrid Stream & Playback Diagnostics Laboratory
 */
const { createServer } = require('./server/api');
const browserController = require('./browser/controller');
const logger = require('./utils/logger');

const PORT = process.env.PORT || 3005;

process.on('uncaughtException', (err) => {
    logger.error(`Uncaught exception: ${err.message}`);
});
process.on('unhandledRejection', (reason) => {
    logger.error(`Unhandled rejection: ${reason}`);
});

async function bootstrap() {
    logger.info('Starting 7Reels Multi-Server Laboratory...');

    // Standing heartbeat to guarantee Node process stays alive indefinitely
    setInterval(() => {}, 60000);

    // Start API Server
    const { server } = createServer(PORT);
    logger.success(`7Reels Laboratory is ready and standing by on port ${PORT}`);

    // Graceful Shutdown
    const shutdown = async () => {
        logger.info('Shutting down 7Reels server and saving session...');
        await browserController.close();
        server.close(() => {
            logger.info('Server stopped.');
            process.exit(0);
        });
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}

bootstrap().catch(err => {
    logger.error(`Bootstrap failure: ${err.message}`);
    process.exit(1);
});
