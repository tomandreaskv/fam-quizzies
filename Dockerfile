# Full image names, so that Podman does not ask which registry to use.
FROM docker.io/library/node:22-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

FROM docker.io/library/gradle:9.9.4-jdk21 AS backend
WORKDIR /app/backend
COPY backend/build.gradle.kts backend/settings.gradle.kts ./
COPY backend/src ./src
COPY --from=frontend /app/backend/src/main/resources/static ./src/main/resources/static
# Keeps the downloaded libraries between builds.
RUN --mount=type=cache,id=familyquiz-gradle,target=/gradle-cache gradle --no-daemon -g /gradle-cache bootJar

FROM docker.io/library/eclipse-temurin:21-jre
WORKDIR /app
COPY --from=backend /app/backend/build/libs/*.jar app.jar
EXPOSE 8080
CMD ["java", "-jar", "app.jar"]
