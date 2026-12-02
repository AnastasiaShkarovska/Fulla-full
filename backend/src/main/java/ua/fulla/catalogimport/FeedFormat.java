package ua.fulla.catalogimport;

import java.io.ByteArrayInputStream;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;

/**
 * The format of a brand's feed by its XML root element (ADR-0017): {@code rss} / {@code feed}
 * (Google Merchant / Facebook), {@code yml_catalog} (Rozetka / Prom YML). The encoding comes
 * from the XML declaration (windows-1251 YML feeds are common). DTDs and external entities off.
 */
final class FeedFormat {

    private FeedFormat() {}

    /** The local name of the root element; null when the bytes are not XML. */
    static String root(byte[] body) {
        XMLInputFactory factory = XMLInputFactory.newFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        try {
            XMLStreamReader reader = factory.createXMLStreamReader(new ByteArrayInputStream(body));
            try {
                while (reader.hasNext()) {
                    if (reader.next() == XMLStreamConstants.START_ELEMENT) {
                        return reader.getLocalName();
                    }
                }
                return null;
            } finally {
                reader.close();
            }
        } catch (XMLStreamException e) {
            return null;
        }
    }
}
