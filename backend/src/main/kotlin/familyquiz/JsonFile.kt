package familyquiz

import tools.jackson.databind.JavaType
import tools.jackson.databind.SerializationFeature
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.jacksonMapperBuilder
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING

val fileJson: JsonMapper = jacksonMapperBuilder().enable(SerializationFeature.INDENT_OUTPUT).build()

/** A file of `{"schemaVersion": 1, "<name>": [...]}`. */
class JsonFile<T : Any>(private val path: Path, private val name: String, itemType: Class<T>) {
    private val listType: JavaType = fileJson.typeFactory.constructCollectionType(List::class.java, itemType)

    fun exists() = Files.exists(path)

    fun read(): List<T> = parse(Files.readAllBytes(path))

    fun parse(bytes: ByteArray): List<T> {
        val root = fileJson.readTree(bytes)
        val version = root.path("schemaVersion").asInt(0)
        check(version == SCHEMA_VERSION) { "$path has schemaVersion $version, but this app reads $SCHEMA_VERSION" }
        return fileJson.treeToValue(root.get(name), listType)
    }

    /** Writes a new file and then swaps it in, so a crash never leaves half a file. */
    fun write(items: List<T>) {
        val tmp = path.resolveSibling("${path.fileName}.tmp")
        Files.write(tmp, fileJson.writeValueAsBytes(linkedMapOf("schemaVersion" to SCHEMA_VERSION, name to items)))
        Files.move(tmp, path, REPLACE_EXISTING, ATOMIC_MOVE)
    }

    private companion object {
        const val SCHEMA_VERSION = 1
    }
}
