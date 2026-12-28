package familyquiz

import org.slf4j.LoggerFactory
import tools.jackson.databind.JavaType
import tools.jackson.databind.SerializationFeature
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.jacksonMapperBuilder
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING

val fileJson: JsonMapper = jacksonMapperBuilder().enable(SerializationFeature.INDENT_OUTPUT).build()

/** A file of `{"schemaVersion": 1, "<name>": [...]}`. */
class JsonFile<T : Any>(private val path: Path, private val name: String, itemType: Class<T>) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val listType: JavaType = fileJson.typeFactory.constructCollectionType(List::class.java, itemType)

    fun exists() = Files.exists(path)

    fun read(): List<T> =
        parse(Files.readAllBytes(path)).also { log.info("Read {} {} from {}", it.size, name, path) }

    fun parse(bytes: ByteArray): List<T> {
        val root = fileJson.readTree(bytes)
        val version = root.path("schemaVersion").asInt(0)
        check(version == SCHEMA_VERSION) { "$path has schemaVersion $version, but this app reads $SCHEMA_VERSION" }
        return fileJson.treeToValue(root.get(name), listType)
    }

    /** Writes a new file and then swaps it in, so a crash never leaves half a file. */
    fun write(items: List<T>) {
        val start = System.nanoTime()
        val bytes = fileJson.writeValueAsBytes(linkedMapOf("schemaVersion" to SCHEMA_VERSION, name to items))
        try {
            val tmp = path.resolveSibling("${path.fileName}.tmp")
            Files.write(tmp, bytes)
            Files.move(tmp, path, REPLACE_EXISTING, ATOMIC_MOVE)
        } catch (e: IOException) {
            log.error("Could not save {} {} to {}", items.size, name, path, e)
            throw e
        }
        log.info("Saved {} {} to {}, {} kB in {} ms", items.size, name, path, Math.ceilDiv(bytes.size, 1024), millisSince(start))
    }

    private companion object {
        const val SCHEMA_VERSION = 1
    }
}
