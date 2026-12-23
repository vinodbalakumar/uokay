import "reflect-metadata";
import { ValidationPipe, RequestMethod } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import { AppModule } from "./app.module.js";
import { assertDevelopmentOnlyConfiguration, configuration } from "./config.js";
import { ApiExceptionFilter } from "./http.js";

async function bootstrap(): Promise<void> {
  assertDevelopmentOnlyConfiguration();
  const app = await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });
  app.use(helmet({ contentSecurityPolicy: false }));
  app.setGlobalPrefix("api/v1", { exclude: [{ path: "health", method: RequestMethod.GET }] });
  app.enableCors({
    origin: [process.env.ADMIN_WEB_ORIGIN ?? "http://localhost:5173", process.env.PUBLIC_WEB_ORIGIN]
      .filter((value): value is string => Boolean(value?.trim()))
      .flatMap((value) => value.split(",").map((origin) => origin.trim()).filter(Boolean)),
    credentials: false,
  });
  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    transformOptions: { enableImplicitConversion: true },
  }));
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle("UOkay API")
    .setDescription("Local development API. OTP and call signaling use explicit local simulations.")
    .setVersion("0.1.0")
    .addBearerAuth()
    .build();
  SwaggerModule.setup("docs", app, SwaggerModule.createDocument(app, swaggerConfig));
  await app.listen(configuration.port, "0.0.0.0");
}

void bootstrap();
